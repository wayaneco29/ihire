"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Controller, type FieldValues } from "react-hook-form";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { CharacterCount } from "@tiptap/extensions";
import {
  Bars3BottomLeftIcon,
  Bars3BottomRightIcon,
  Bars3CenterLeftIcon,
  Bars3Icon,
  BoldIcon,
  ItalicIcon,
  LinkIcon,
  ListBulletIcon,
  UnderlineIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { JOB_DESCRIPTION_PROSE_CLASSES } from "@/components/job-postings/job-description-classes";
import { getJobDescriptionText } from "@/utils/job-description";
import { cn } from "@/utils/cn";
import { FieldFrame } from "./FieldFrame";
import { fieldId, type FormControlProps } from "./field-types";

type FormRichTextEditorProps<T extends FieldValues> = FormControlProps<T> & {
  maxLength?: number;
};

type RichTextEditorInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  inputRef: (element: HTMLElement | null) => void;
  describedBy?: string;
  invalid: boolean;
  maxLength: number;
};

const TEXT_ALIGNMENTS = ["left", "center", "right", "justify"] as const;
type TextAlignment = (typeof TEXT_ALIGNMENTS)[number];
const TEXT_ALIGNMENT_ICONS = {
  left: Bars3BottomLeftIcon,
  center: Bars3CenterLeftIcon,
  right: Bars3BottomRightIcon,
  justify: Bars3Icon,
};

function isSafeLink(value: string) {
  return (
    /^(https?:\/\/|mailto:)/i.test(value) ||
    (value.startsWith("/") && !value.startsWith("//")) ||
    value.startsWith("#")
  );
}

function EditorToolbarButton({
  label,
  active = false,
  children,
  onClick,
}: Readonly<{
  label: string;
  active?: boolean;
  children: ReactNode;
  onClick: () => void;
}>) {
  return (
    <Button
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "min-w-11 !px-2.5",
        active && "!border-primary !bg-primary-light !text-primary",
      )}
      onClick={onClick}
      title={label}
      type="button"
      variant="bordered"
    >
      {children}
    </Button>
  );
}

function RichTextEditorInput({
  id,
  value,
  onChange,
  onBlur,
  inputRef,
  describedBy,
  invalid,
  maxLength,
}: Readonly<RichTextEditorInputProps>) {
  const [previewMode, setPreviewMode] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          autolink: true,
          linkOnPaste: true,
          openOnClick: false,
          protocols: ["mailto"],
          isAllowedUri: (url, context) =>
            context.defaultValidate(url) && isSafeLink(url),
          HTMLAttributes: {
            rel: "noopener noreferrer nofollow",
            target: "_blank",
          },
        },
      }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
        alignments: [...TEXT_ALIGNMENTS],
        defaultAlignment: "left",
      }),
      CharacterCount.configure({
        limit: maxLength,
        mode: "textSize",
        autoTrim: false,
      }),
    ],
    [maxLength],
  );
  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: value,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-labelledby": `${id}-label`,
        "aria-multiline": "true",
        class: "rounded! focus:outline-none!",
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      onChange(updatedEditor.getHTML());
    },
    onBlur,
  });
  const editorCharacterCount = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) =>
      currentEditor?.storage.characterCount.characters() ?? null,
  });
  const characterCount =
    editorCharacterCount ?? getJobDescriptionText(value).length;

  useEffect(() => {
    if (!editor) return;
    inputRef(editor.view.dom);
  }, [editor, inputRef]);

  useEffect(() => {
    if (!editor) return;
    if (value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  useEffect(() => {
    editor?.setEditable(!previewMode, false);
    if (editor) {
      editor.view.dom.setAttribute("aria-readonly", String(previewMode));
      editor.view.dom.setAttribute("aria-invalid", String(invalid));
      if (describedBy) {
        editor.view.dom.setAttribute("aria-describedby", describedBy);
      } else {
        editor.view.dom.removeAttribute("aria-describedby");
      }
    }
  }, [describedBy, editor, invalid, previewMode]);

  const applyLink = () => {
    if (!editor) return;
    setLinkError(null);
    const currentHref = editor.getAttributes("link").href as string | undefined;
    const enteredUrl = window.prompt(
      "Enter a web address or email link",
      currentHref ?? "https://",
    );
    if (enteredUrl === null) return;
    const trimmedUrl = enteredUrl.trim();
    if (!trimmedUrl) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }

    const href = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedUrl)
      ? `mailto:${trimmedUrl}`
      : /^[^:/?#]+\.[^:/?#]+/.test(trimmedUrl)
        ? `https://${trimmedUrl}`
        : trimmedUrl;
    if (!isSafeLink(href)) {
      setLinkError("Enter an http, https, mailto, or relative link.");
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href, rel: "noopener noreferrer nofollow", target: "_blank" })
      .run();
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border bg-panel focus-within:ring-2 focus-within:ring-primary/25",
        invalid ? "border-danger" : "border-line-strong",
      )}
    >
      <div
        aria-label="Job description editor modes"
        className="flex items-center gap-1 border-b border-line-subtle bg-panel-muted p-2"
      >
        <Button
          aria-pressed={!previewMode}
          className="!min-h-11 !px-3 text-sm"
          onClick={() => setPreviewMode(false)}
          type="button"
          variant={previewMode ? "ghost" : "bordered"}
        >
          Write
        </Button>
        <Button
          aria-pressed={previewMode}
          className="!min-h-11 !px-3 text-sm"
          onClick={() => setPreviewMode(true)}
          type="button"
          variant={previewMode ? "bordered" : "ghost"}
        >
          Preview
        </Button>
      </div>

      {!previewMode && (
        <>
          <div
            aria-label="Description formatting"
            className="flex flex-wrap items-center gap-2 border-b border-line-subtle px-3 py-2"
            role="toolbar"
          >
            <EditorToolbarButton
              active={editor?.isActive("bold")}
              label="Bold"
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <BoldIcon aria-hidden="true" className="size-4" />
            </EditorToolbarButton>
            <EditorToolbarButton
              active={editor?.isActive("italic")}
              label="Italic"
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <ItalicIcon aria-hidden="true" className="size-4" />
            </EditorToolbarButton>
            <EditorToolbarButton
              active={editor?.isActive("underline")}
              label="Underline"
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon aria-hidden="true" className="size-4" />
            </EditorToolbarButton>
            <span
              aria-hidden="true"
              className="mx-1 h-7 border-l border-line"
            />
            <EditorToolbarButton
              active={editor?.isActive("heading", { level: 2 })}
              label="Heading 2"
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 2 }).run()
              }
            >
              <span className="text-xs font-bold">H2</span>
            </EditorToolbarButton>
            <EditorToolbarButton
              active={editor?.isActive("heading", { level: 3 })}
              label="Heading 3"
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 3 }).run()
              }
            >
              <span className="text-xs font-bold">H3</span>
            </EditorToolbarButton>
            <EditorToolbarButton
              active={editor?.isActive("bulletList")}
              label="Bulleted list"
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <ListBulletIcon aria-hidden="true" className="size-4" />
            </EditorToolbarButton>
            <EditorToolbarButton
              active={editor?.isActive("orderedList")}
              label="Numbered list"
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <span className="text-xs font-semibold">1.</span>
            </EditorToolbarButton>
            <EditorToolbarButton
              active={editor?.isActive("link")}
              label="Add or edit link"
              onClick={applyLink}
            >
              <LinkIcon aria-hidden="true" className="size-4" />
            </EditorToolbarButton>
            <span
              aria-hidden="true"
              className="mx-1 h-7 border-l border-line"
            />
            <div aria-label="Text alignment" className="flex gap-2" role="group">
              {TEXT_ALIGNMENTS.map((alignment: TextAlignment) => {
                const AlignmentIcon = TEXT_ALIGNMENT_ICONS[alignment];
                return (
                  <EditorToolbarButton
                    active={Boolean(
                      editor &&
                        (editor.isActive("paragraph", {
                          textAlign: alignment,
                        }) ||
                          editor.isActive("heading", {
                            textAlign: alignment,
                          })),
                    )}
                    key={alignment}
                    label={`Align ${alignment}`}
                    onClick={() =>
                      editor?.chain().focus().setTextAlign(alignment).run()
                    }
                  >
                    <AlignmentIcon aria-hidden="true" className="size-4" />
                  </EditorToolbarButton>
                );
              })}
            </div>
          </div>
          {linkError && (
            <p
              className="border-b border-line-subtle px-3 py-2 text-xs text-danger"
              role="status"
            >
              {linkError}
            </p>
          )}
        </>
      )}

      <div className="min-h-48 px-4 py-3">
        {editor ? (
          <EditorContent
            className={cn(
              "min-h-40 outline-none [&_.ProseMirror]:min-h-40 [&_.ProseMirror]:outline-none",
              JOB_DESCRIPTION_PROSE_CLASSES,
            )}
            editor={editor}
          />
        ) : (
          <div aria-hidden="true" className="min-h-40" />
        )}
        {previewMode && editor?.isEmpty && (
          <p className="mt-3 text-sm text-muted">
            No description to preview yet.
          </p>
        )}
      </div>

      <div className="border-t border-line-subtle px-4 py-2">
        <p aria-live="polite" className="text-right text-xs text-muted">
          {characterCount.toLocaleString()} / {maxLength.toLocaleString()}{" "}
          characters
        </p>
      </div>
    </div>
  );
}

export function FormRichTextEditor<T extends FieldValues>(
  props: FormRichTextEditorProps<T>,
) {
  const {
    control,
    name,
    label,
    id,
    hint,
    required,
    rules,
    maxLength = 10_000,
  } = props;
  const editorId = fieldId(name, id);

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field, fieldState }) => (
        <FieldFrame
          error={fieldState.error?.message}
          hint={hint}
          id={editorId}
          label={label}
          required={required}
        >
          <RichTextEditorInput
            id={editorId}
            inputRef={field.ref}
            describedBy={
              fieldState.error
                ? `${editorId}-error`
                : hint
                  ? `${editorId}-hint`
                  : undefined
            }
            invalid={fieldState.invalid}
            maxLength={maxLength}
            onBlur={field.onBlur}
            onChange={field.onChange}
            value={(field.value ?? "") as string}
          />
        </FieldFrame>
      )}
    />
  );
}
