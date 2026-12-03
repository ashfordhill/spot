import type { FileRef } from "@spot/core";
import { IconPlus, IconX } from "@tabler/icons-react";
import { useRef } from "react";
import { api } from "../api.ts";
import { I } from "./Icon.tsx";

/*
 * An attachment: a sky diamond with the file's name under it. Pressing it opens the file in a new
 * tab. In compose a small ✕ takes it off, and a dashed diamond with a `+` adds files.
 */

type DiamondProps = {
  file: Pick<FileRef, "name"> & { id?: string };
  /** Shown while the file is still on its way to the hub. */
  pending?: boolean;
  onRemove?: () => void;
};

export function Diamond({ file, pending = false, onRemove }: DiamondProps) {
  const inside = (
    <>
      <span className="gem" />
      <span className="name">{file.name}</span>
    </>
  );
  return (
    <span className={pending ? "file pending" : "file"}>
      {file.id && !pending ? (
        <a
          className="open"
          href={api.fileUrl(file.id)}
          target="_blank"
          rel="noopener noreferrer"
          title={file.name}
        >
          {inside}
        </a>
      ) : (
        <span className="open" title={file.name}>
          {inside}
        </span>
      )}
      {onRemove && !pending && (
        <button
          type="button"
          className="rm press"
          title={`Take off ${file.name}`}
          aria-label={`Take off ${file.name}`}
          onClick={onRemove}
        >
          <I of={IconX} />
        </button>
      )}
    </span>
  );
}

/** The dashed diamond: opens the file picker. */
export function AddDiamond({ onFiles }: { onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="file">
      <button
        type="button"
        className="open add press"
        title="Add files"
        aria-label="Add files"
        onClick={() => input.current?.click()}
      >
        <span className="gem">
          <I of={IconPlus} />
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Files to attach"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </span>
  );
}
