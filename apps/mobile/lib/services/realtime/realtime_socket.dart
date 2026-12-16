/// The part of Socket.IO (Engine.IO 4, WebSocket only) the app needs to
/// listen to the backend's `/realtime` gateway (RON-336): join the namespace,
/// answer pings and read events. It never emits an event.
///
/// The session cookie goes in the handshake's header. No `Origin` is sent: a
/// native client has none, and the gateway checks only one that is present.
/// Nothing here is logged (P14).
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';

const realtimeNamespace = '/realtime';

/// A text WebSocket. Behind a function so tests use a fake.
abstract class RealtimeChannel {
  Stream<String> get messages;
  void send(String message);
  Future<void> close();
}

typedef RealtimeConnect =
    Future<RealtimeChannel> Function(Uri url, Map<String, String> headers);

class _WebSocketChannel implements RealtimeChannel {
  _WebSocketChannel(this._socket);

  final WebSocket _socket;

  @override
  Stream<String> get messages =>
      _socket.where((data) => data is String).cast<String>();

  @override
  void send(String message) => _socket.add(message);

  @override
  Future<void> close() async {
    await _socket.close();
  }
}

/// The real connection.
Future<RealtimeChannel> connectWebSocket(
  Uri url,
  Map<String, String> headers,
) async => _WebSocketChannel(
  await WebSocket.connect(
    url.toString(),
    headers: headers,
  ).timeout(const Duration(seconds: 10)),
);

/// How the app opens the realtime connection; `null` turns it off. Only
/// `main.dart` sets it, so a test never opens a socket or starts its timers
/// unless it provides its own.
final realtimeConnectProvider = Provider<RealtimeConnect?>((ref) => null);

/// The WebSocket address for the API at [apiBaseUrl]: the gateway sits at the
/// origin's `/socket.io/`, as it does for the web.
Uri realtimeUrl(String apiBaseUrl) {
  final api = Uri.parse(apiBaseUrl);
  return Uri(
    scheme: api.scheme == 'https' ? 'wss' : 'ws',
    host: api.host,
    port: api.hasPort ? api.port : null,
    path: '/socket.io/',
    queryParameters: const {'EIO': '4', 'transport': 'websocket'},
  );
}

/// Why a connection ended.
enum RealtimeClose {
  /// The server closed the namespace or refused it: the session or its
  /// company is no longer what the socket was opened for.
  server,

  /// The network or the transport dropped, or the server went silent.
  transport,
}

/// One connection, for one signed-in workspace. Once closed it stays closed.
class RealtimeSession {
  RealtimeSession({required this.onEvent, required this.onClosed});

  final void Function(String name, Object? payload) onEvent;
  final void Function(RealtimeClose reason) onClosed;

  RealtimeChannel? _channel;
  StreamSubscription<String>? _messages;
  Timer? _silence;
  bool _closed = false;

  /// The server's ping interval plus its timeout, from the handshake.
  Duration _patience = const Duration(seconds: 45);

  Future<void> open(
    RealtimeConnect connect,
    Uri url,
    Map<String, String> headers,
  ) async {
    _watch();
    final RealtimeChannel channel;
    try {
      channel = await connect(url, headers);
    } catch (_) {
      _end(RealtimeClose.transport);
      return;
    }
    if (_closed) {
      unawaited(channel.close().catchError((_) {}));
      return;
    }
    _channel = channel;
    _messages = channel.messages.listen(
      _receive,
      onError: (_) => _end(RealtimeClose.transport),
      onDone: () => _end(RealtimeClose.transport),
    );
  }

  void _watch() {
    _silence?.cancel();
    _silence = Timer(_patience, () => _end(RealtimeClose.transport));
  }

  void _receive(String message) {
    if (_closed || message.isEmpty) return;
    _watch();
    switch (message[0]) {
      // Engine.IO open: join the namespace.
      case '0':
        final open = _json(message.substring(1));
        if (open is Map &&
            open['pingInterval'] is int &&
            open['pingTimeout'] is int) {
          _patience = Duration(
            milliseconds:
                (open['pingInterval'] as int) + (open['pingTimeout'] as int),
          );
          _watch();
        }
        _channel?.send('40$realtimeNamespace,');
      case '1':
        _end(RealtimeClose.transport);
      case '2':
        _channel?.send('3');
      case '4':
        _packet(message.substring(1));
    }
  }

  /// A Socket.IO packet: `<type>/realtime,<json>`.
  void _packet(String packet) {
    if (packet.isEmpty) return;
    var body = packet.substring(1);
    if (!body.startsWith(realtimeNamespace)) return;
    body = body.substring(realtimeNamespace.length);
    if (body.startsWith(',')) body = body.substring(1);
    switch (packet[0]) {
      // Server disconnect, or the namespace was refused.
      case '1' || '4':
        _end(RealtimeClose.server);
      case '2':
        final start = body.indexOf('[');
        if (start < 0) return;
        final event = _json(body.substring(start));
        if (event is List && event.isNotEmpty && event.first is String) {
          onEvent(event.first as String, event.length > 1 ? event[1] : null);
        }
    }
  }

  static Object? _json(String text) {
    try {
      return jsonDecode(text);
    } on FormatException {
      return null;
    }
  }

  void _end(RealtimeClose reason) {
    if (_closed) return;
    close();
    onClosed(reason);
  }

  /// Closes without reporting.
  void close() {
    if (_closed) return;
    _closed = true;
    _silence?.cancel();
    unawaited(_messages?.cancel());
    final channel = _channel;
    if (channel != null) unawaited(channel.close().catchError((_) {}));
  }
}
