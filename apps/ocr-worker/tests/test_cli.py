from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import ModuleType
import unittest
from unittest.mock import Mock, call, patch

from worker import __main__ as cli


class EngineUnavailable(Exception):
    pass


class CliTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.model_dir = Path(self.directory.name).resolve() / "model-cache"
        self.engine = ModuleType("worker.engine")
        self.engine.EngineUnavailable = EngineUnavailable
        self.engine._validate_local_models = Mock()
        self.engine.load_model = Mock()
        self.calls = Mock()
        self.calls.attach_mock(self.engine._validate_local_models, "validate")
        self.calls.attach_mock(self.engine.load_model, "load")

    def invoke(self, *arguments: str, environment=None) -> str:
        output = StringIO()
        with (
            patch.dict(sys.modules, {"worker.engine": self.engine}),
            patch.dict("os.environ", {
                "PADDLEOCR_MODEL_DIR": str(self.model_dir),
                **(environment or {}),
            }, clear=True),
            patch.object(sys, "argv", ["worker", *arguments]),
            redirect_stdout(output),
        ):
            cli.main()
        return output.getvalue()

    def test_ensure_models_reuses_valid_cache_without_loading(self) -> None:
        output = self.invoke("--ensure-models")

        self.engine._validate_local_models.assert_called_once()
        self.engine.load_model.assert_not_called()
        self.assertIn("already ready", output)
        self.assertFalse(self.model_dir.exists())

    def test_check_models_validates_configured_cache_without_loading_or_serving(self) -> None:
        with patch.dict(sys.modules, {"uvicorn": None, "worker.app": None}):
            output = self.invoke("--check-models", environment={
                "PADDLEOCR_DETECTION_MODEL": "custom_detection",
                "PADDLEOCR_RECOGNITION_MODEL": "custom_recognition",
            })

        self.engine._validate_local_models.assert_called_once()
        settings = self.engine._validate_local_models.call_args.args[0]
        self.assertEqual(settings.model_dir, self.model_dir)
        self.assertEqual(settings.detection_model, "custom_detection")
        self.assertEqual(settings.recognition_model, "custom_recognition")
        self.engine.load_model.assert_not_called()
        self.assertIn("models are ready", output)
        self.assertFalse(self.model_dir.exists())

    def test_check_models_reports_missing_cache_without_downloading_or_creating_it(self) -> None:
        self.engine._validate_local_models.side_effect = EngineUnavailable("missing weights")

        with (
            patch.dict(sys.modules, {"uvicorn": None, "worker.app": None}),
            self.assertRaisesRegex(EngineUnavailable, "missing weights"),
        ):
            self.invoke("--check-models")

        self.engine._validate_local_models.assert_called_once()
        self.engine.load_model.assert_not_called()
        self.assertFalse(self.model_dir.exists())

    def test_ensure_models_provisions_missing_cache_then_validates(self) -> None:
        self.engine._validate_local_models.side_effect = [EngineUnavailable("missing weights"), None]

        output = self.invoke("--ensure-models")

        settings = self.engine.load_model.call_args.args[0]
        self.assertEqual(self.calls.mock_calls, [
            call.validate(settings),
            call.load(settings, download=True),
            call.validate(settings),
        ])
        self.assertTrue(self.model_dir.is_dir())
        self.assertIn("models are ready", output)

    def test_ensure_models_preserves_configured_cache_and_model_names(self) -> None:
        self.engine._validate_local_models.side_effect = [EngineUnavailable("missing weights"), None]

        self.invoke("--ensure-models", environment={
            "PADDLEOCR_DETECTION_MODEL": "custom_detection",
            "PADDLEOCR_RECOGNITION_MODEL": "custom_recognition",
        })

        settings = self.engine.load_model.call_args.args[0]
        self.assertEqual(settings.model_dir, self.model_dir)
        self.assertEqual(settings.detection_model, "custom_detection")
        self.assertEqual(settings.recognition_model, "custom_recognition")
        self.assertEqual(self.engine._validate_local_models.call_args_list, [call(settings), call(settings)])

    def test_provisioning_failure_propagates(self) -> None:
        self.engine._validate_local_models.side_effect = EngineUnavailable("missing weights")
        self.engine.load_model.side_effect = RuntimeError("download failed")

        with self.assertRaisesRegex(RuntimeError, "download failed"):
            self.invoke("--ensure-models")

        self.engine._validate_local_models.assert_called_once()

    def test_post_provisioning_validation_failure_propagates(self) -> None:
        self.engine._validate_local_models.side_effect = [
            EngineUnavailable("missing weights"), EngineUnavailable("incomplete download"),
        ]

        with self.assertRaisesRegex(EngineUnavailable, "incomplete download"):
            self.invoke("--ensure-models")

        self.engine.load_model.assert_called_once()

    def test_unexpected_cache_validation_error_does_not_trigger_download(self) -> None:
        self.engine._validate_local_models.side_effect = PermissionError("cache unreadable")

        with self.assertRaisesRegex(PermissionError, "cache unreadable"):
            self.invoke("--ensure-models")

        self.engine.load_model.assert_not_called()

    def test_explicit_download_always_loads_then_validates(self) -> None:
        output = self.invoke("--download-models")

        settings = self.engine.load_model.call_args.args[0]
        self.assertEqual(self.calls.mock_calls, [
            call.load(settings, download=True), call.validate(settings),
        ])
        self.assertIn("models are ready", output)

    def test_explicit_download_propagates_failed_validation(self) -> None:
        self.engine._validate_local_models.side_effect = EngineUnavailable("incomplete download")

        with self.assertRaisesRegex(EngineUnavailable, "incomplete download"):
            self.invoke("--download-models")

    def test_model_modes_are_mutually_exclusive(self) -> None:
        for arguments in [
            ("--download-models", "--ensure-models"),
            ("--check-models", "--ensure-models"),
            ("--check-models", "--download-models"),
        ]:
            with self.subTest(arguments=arguments):
                with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as error:
                    self.invoke(*arguments)
                self.assertEqual(error.exception.code, 2)
        self.engine.load_model.assert_not_called()
        self.engine._validate_local_models.assert_not_called()

    def test_normal_mode_starts_http_server_without_provisioning(self) -> None:
        uvicorn = ModuleType("uvicorn")
        uvicorn.run = Mock()
        app = ModuleType("worker.app")
        app.create_app = Mock(return_value=object())

        with patch.dict(sys.modules, {"uvicorn": uvicorn, "worker.app": app}):
            output = self.invoke(environment={"PADDLEOCR_HOST": "0.0.0.0", "PADDLEOCR_PORT": "8100"})

        settings = app.create_app.call_args.args[0]
        self.assertEqual(settings.model_dir, self.model_dir)
        uvicorn.run.assert_called_once_with(
            app.create_app.return_value, host="0.0.0.0", port=8100, workers=1, access_log=False,
        )
        self.engine.load_model.assert_not_called()
        self.engine._validate_local_models.assert_not_called()
        self.assertEqual(output, "")


if __name__ == "__main__":
    unittest.main()
