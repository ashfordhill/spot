import type { FolderList } from "@spot/core";
import { IconArrowLeft, IconCheck, IconFolder } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Box } from "./Box.tsx";
import { I } from "./Icon.tsx";
import { RoundButton } from "./RoundButton.tsx";
import { Slip } from "./Slip.tsx";
import { Slot } from "./Slot.tsx";

/*
 * The folder picker: a small box over the task box. The saved folders first (pressing one chooses
 * it), then the folders of this machine from the home folder down (pressing one goes into it; ✓
 * chooses the one you are in). Choosing a folder saves it.
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `path` with the home folder written as `~`. */
export function short(path: string, home: string | null): string {
  if (!home || home === "/") return path;
  if (path === home) return "~";
  return path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

type PickerProps = { onChoose: (path: string) => void; onClose: () => void };

export function FolderPicker({ onChoose, onClose }: PickerProps) {
  const [saved, setSaved] = useState<string[]>([]);
  const [home, setHome] = useState<string | null>(null);
  const [here, setHere] = useState<FolderList | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.settings().then(
      (settings) => live && setSaved(settings.folders),
      (e) => live && setError(message(e)),
    );
    api.folders().then(
      (list) => {
        if (!live) return;
        setHome(list.path);
        setHere(list);
      },
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, []);

  const go = (under: string) => {
    setError(null);
    api.folders(under).then(setHere, (e) => setError(message(e)));
  };

  const choose = async (path: string) => {
    setError(null);
    try {
      const { folders } = await api.settings();
      if (!folders.includes(path)) await api.patchSettings({ folders: [...folders, path] });
      onChoose(path);
    } catch (e) {
      setError(message(e));
    }
  };

  return (
    <Box label="Choose a folder" className="picker" onClose={onClose}>
      <h2 className="heading">Choose a folder</h2>
      <div className="middle">
        {saved.length > 0 && (
          <Slot caption="Saved">
            <div className="rows">
              {saved.map((path) => (
                <button
                  key={path}
                  type="button"
                  className="row"
                  title={path}
                  onClick={() => void choose(path)}
                >
                  <I of={IconFolder} />
                  <span>{short(path, home)}</span>
                </button>
              ))}
            </div>
          </Slot>
        )}
        <Slot
          caption={
            <>
              <button
                type="button"
                className="sq small sticker press"
                title="Up one folder"
                aria-label="Up one folder"
                disabled={!here?.parent}
                onClick={() => here?.parent && go(here.parent)}
              >
                <I of={IconArrowLeft} />
              </button>
              <span className="path" title={here?.path}>
                {here ? short(here.path, home) : ""}
              </span>
            </>
          }
        >
          <div className="rows browse">
            {here?.folders.map((name) => (
              <button
                key={name}
                type="button"
                className="row"
                onClick={() => go(here.path === "/" ? `/${name}` : `${here.path}/${name}`)}
              >
                <I of={IconFolder} />
                <span>{name}</span>
              </button>
            ))}
          </div>
        </Slot>
      </div>
      {error && <Slip>{error}</Slip>}
      <div className="acts">
        <span className="mid" />
        <RoundButton
          tone="go"
          label="Choose this folder"
          disabled={!here}
          onPress={() => here && void choose(here.path)}
        >
          <I of={IconCheck} />
        </RoundButton>
      </div>
    </Box>
  );
}
