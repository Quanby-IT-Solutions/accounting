"use client"

import { useEffect } from "react"
import Placeholder from "@tiptap/extension-placeholder"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"

import { Button } from "@/core/components/ui/button"

type ReceiptTemplateEditorProps = {
	value: string
	onChange: (value: string) => void
}

export function ReceiptTemplateEditor({ value, onChange }: ReceiptTemplateEditorProps) {
	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				heading: false,
				blockquote: false,
				codeBlock: false,
				horizontalRule: false,
			}),
			Placeholder.configure({
				placeholder: "Invoice footer, BIR note, audit reminder...",
			}),
		],
		content: value,
		editorProps: {
			attributes: {
				class:
					"min-h-32 rounded-b-md border border-t-0 bg-card px-3 py-2 text-sm outline-none prose-p:my-1 prose-ul:my-1 prose-ol:my-1",
			},
		},
		immediatelyRender: false,
		onUpdate: ({ editor }) => onChange(editor.getHTML()),
	})

	useEffect(() => {
		if (!editor || editor.getHTML() === value) return
		editor.commands.setContent(value, { emitUpdate: false })
	}, [editor, value])

	const controls = [
		{ label: "B", active: "bold" as const, run: () => editor?.chain().focus().toggleBold().run() },
		{
			label: "I",
			active: "italic" as const,
			run: () => editor?.chain().focus().toggleItalic().run(),
		},
		{
			label: "List",
			active: "bulletList" as const,
			run: () => editor?.chain().focus().toggleBulletList().run(),
		},
		{
			label: "Numbered",
			active: "orderedList" as const,
			run: () => editor?.chain().focus().toggleOrderedList().run(),
		},
	]

	return (
		<div>
			<div className="bg-muted/40 flex flex-wrap items-center gap-1 rounded-t-md border px-2 py-2">
				{controls.map(control => (
					<Button
						key={control.label}
						type="button"
						size="sm"
						variant={editor?.isActive(control.active) ? "default" : "outline"}
						onClick={control.run}
					>
						{control.label}
					</Button>
				))}
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={() => editor?.chain().focus().undo().run()}
				>
					Undo
				</Button>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={() => editor?.chain().focus().redo().run()}
				>
					Redo
				</Button>
			</div>
			<EditorContent editor={editor} />
		</div>
	)
}
