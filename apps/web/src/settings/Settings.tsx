import {
  type AgentInfo,
  type Avatar,
  type AvatarKind,
  type Colour,
  colours,
  DUPLICATE_EXTENSION,
  type ExtensionInfo,
  type Permission,
  type SettingsPatch,
  type Settings as SettingsShape,
} from "@spot/core";
import {
  IconBolt,
  IconCheck,
  IconDice5,
  IconFolder,
  IconLock,
  IconMoon,
  IconPencil,
  IconPlus,
  IconPuzzle,
  IconRobot,
  IconSun,
  IconUser,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useState } from "react";
import { api } from "../api.ts";
import { Bar } from "../parts/Bar.tsx";
import { Face } from "../parts/Face.tsx";
import { FolderPicker, short } from "../parts/FolderPicker.tsx";
import { I } from "../parts/Icon.tsx";
import { Slip } from "../parts/Slip.tsx";
import { useDesk } from "../store.ts";
import { setTheme, type Theme, useTheme } from "../theme/theme.ts";

/*
 * Settings (design section 8): the bar, then the wells: You (the face, the name, the colour, a new
 * face, and whether it is a person or a robot ninja, unit S38), Theme (dark or light, kept in this
 * browser), Hub (the address and whether it is reached), Agent (which agent, its model, the
 * permission), Folders (the saved folders) and Extensions (unit
 * S27: those installed, those Spot ships to install, and adding one from a folder); in three
 * columns (You, Theme, Hub; Agent; Folders, Extensions) when the page area is 1300px wide or more,
 * in two (You, Theme, Hub, Agent; Folders, Extensions) from 860px, in one otherwise. Before
 * joining, only the Hub well shows, with the address, invite and name fields and the join button.
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Well({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="well settings" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function Settings() {
  const me = useDesk((desk) => desk.state?.me ?? null);
  return (
    <div className="page settings">
      <div className={me ? "sheet" : "sheet one"}>
        <Bar name="Settings" />
        {me ? (
          <Joined />
        ) : (
          <div className="wells">
            <Join />
          </div>
        )}
      </div>
    </div>
  );
}

function Joined() {
  const extensions = useDesk((desk) => desk.extensions);
  const [settings, setSettings] = useState<SettingsShape | null>(null);
  const [agents, setAgents] = useState<AgentInfo[] | null>(null);
  const [home, setHome] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.settings().then(
      (saved) => live && setSettings(saved),
      (e) => live && setError(message(e)),
    );
    api.folders().then(
      (list) => live && setHome(list.path),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: an extension switched on or off may bring or take an agent, so the agents are read again when the extensions change.
  useEffect(() => {
    let live = true;
    api.agents().then(
      (all) => live && setAgents(all),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, [extensions]);

  const patch = async (change: SettingsPatch): Promise<boolean> => {
    setError(null);
    try {
      setSettings(await api.patchSettings(change));
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  };

  // Three groups, standing in three columns, two (the first two stacked) or one, as the page area
  // allows (app.css).
  return (
    <div className="wells cols">
      <div className="col a">
        <You />
        <ThemeWell />
        <Hub />
      </div>
      <div className="col b">
        <Agent settings={settings} agents={agents} patch={patch} error={error} />
      </div>
      <div className="col c">
        <Folders settings={settings} home={home} patch={patch} onChange={setSettings} />
        <Extensions extensions={extensions} />
      </div>
    </div>
  );
}

// ── You ─────────────────────────────────────────────────────────────────────

/** A new seed for the dice: a few random letters. */
const newSeed = () => Math.random().toString(36).slice(2, 10);

/** What my face is (unit S38): a person, or a robot ninja; a face without a kind is a person. */
const kinds: { id: AvatarKind; label: string; icon: TablerIcon }[] = [
  { id: "person", label: "A person", icon: IconUser },
  { id: "robot", label: "A robot ninja", icon: IconRobot },
];

function You() {
  const me = useDesk((desk) => desk.state?.me ?? null);
  const [name, setName] = useState(me?.name ?? "");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A name changed elsewhere (another window) shows here, unless it is being written.
  useEffect(() => {
    if (!editing && me) setName(me.name);
  }, [me, editing]);

  if (!me) return null;

  const save = async (change: { name?: string; avatar?: Avatar }) => {
    setError(null);
    try {
      const person = await api.patchMe(change);
      const desk = useDesk.getState();
      const state = desk.state;
      if (state) {
        desk.setState({
          ...state,
          me: person,
          people: state.people.map((one) => (one.id === person.id ? person : one)),
        });
      }
    } catch (e) {
      setError(message(e));
    }
  };

  const saveName = () => {
    setEditing(false);
    const trimmed = name.trim();
    if (trimmed === me.name) return;
    if (trimmed === "") {
      setName(me.name);
      return;
    }
    void save({ name: trimmed });
  };

  // The dice, a colour and a kind each change one thing of the face and keep the others.
  const kind = me.avatar.kind ?? "person";
  return (
    <Well title="You">
      <div className="me">
        <span className="my-face">
          <span className="portrait">
            <Face avatar={me.avatar} large />
            <button
              type="button"
              className="sq small sticker press dice"
              title="New face"
              aria-label="New face"
              onClick={() => void save({ avatar: { ...me.avatar, seed: newSeed() } })}
            >
              <I of={IconDice5} />
            </button>
          </span>
          <span className="face-kinds" role="radiogroup" aria-label="Face">
            {kinds.map(({ id, label, icon }) => (
              <Choice
                key={id}
                label={label}
                icon={icon}
                on={kind === id}
                onPress={() => kind !== id && void save({ avatar: { ...me.avatar, kind: id } })}
              />
            ))}
          </span>
        </span>
        <div className="mine">
          <label className="field">
            <span>Name</span>
            <input
              value={name}
              maxLength={24}
              onFocus={() => setEditing(true)}
              onChange={(event) => setName(event.target.value)}
              onBlur={saveName}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </label>
          <div className="colours" role="radiogroup" aria-label="Colour">
            {colours.map((colour: Colour) => (
              // biome-ignore lint/a11y/useSemanticElements: a dot of colour to press, one of seven.
              <button
                key={colour}
                type="button"
                role="radio"
                aria-checked={colour === me.avatar.colour}
                className="colour sticker press"
                style={{ background: `var(--${colour})` }}
                title={colour}
                aria-label={colour}
                onClick={() =>
                  colour !== me.avatar.colour && void save({ avatar: { ...me.avatar, colour } })
                }
              >
                {colour === me.avatar.colour && <I of={IconCheck} />}
              </button>
            ))}
          </div>
        </div>
      </div>
      {error && <Slip>{error}</Slip>}
    </Well>
  );
}

// ── Theme ───────────────────────────────────────────────────────────────────

const themes: { id: Theme; label: string; icon: TablerIcon }[] = [
  { id: "dark", label: "Dark", icon: IconMoon },
  { id: "light", label: "Light", icon: IconSun },
];

/** Dark or light: shown at once, remembered in this browser (localStorage `spot.theme`). */
function ThemeWell() {
  const theme = useTheme();
  return (
    <Well title="Theme">
      <div className="perms" role="radiogroup" aria-label="Theme">
        {themes.map(({ id, label, icon }) => (
          <Choice
            key={id}
            label={label}
            icon={icon}
            on={theme === id}
            onPress={() => setTheme(id)}
          />
        ))}
      </div>
    </Well>
  );
}

// ── Hub ─────────────────────────────────────────────────────────────────────

function Hub() {
  const hub = useDesk((desk) => desk.state?.hub ?? null);
  if (!hub) return null;
  const said = hub.connected ? "Connected" : "Not connected";
  return (
    <Well title="Hub">
      <p className="line hubline">
        <span
          className={hub.connected ? "linked on" : "linked"}
          role="img"
          title={said}
          aria-label={said}
        />
        <span className="address">{hub.url}</span>
      </p>
    </Well>
  );
}

/** The Hub well before joining: the address, the invite, a name, and Join. */
function Join() {
  const [hubUrl, setHubUrl] = useState("");
  const [invite, setInvite] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = hubUrl.trim() !== "" && invite.trim() !== "" && name.trim() !== "" && !busy;

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      const joined = await api.join({
        hubUrl: hubUrl.trim(),
        invite: invite.trim(),
        name: name.trim(),
      });
      useDesk.getState().setState(joined);
      window.location.hash = "#/inbox";
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) void join();
  };

  return (
    <form className="well settings" aria-label="Hub" onSubmit={submit}>
      <h2>Hub</h2>
      <label className="field">
        <span>Address</span>
        <input
          value={hubUrl}
          placeholder="http://127.0.0.1:4500"
          onChange={(event) => setHubUrl(event.target.value)}
        />
      </label>
      <label className="field">
        <span>Invite</span>
        <input value={invite} onChange={(event) => setInvite(event.target.value)} />
      </label>
      <label className="field">
        <span>Name</span>
        <input value={name} maxLength={24} onChange={(event) => setName(event.target.value)} />
      </label>
      {error && <Slip>{error}</Slip>}
      <button type="submit" className="join sticker press" disabled={!ready}>
        Join
      </button>
    </form>
  );
}

// ── Agent ───────────────────────────────────────────────────────────────────

const permissions: { id: Permission; icon: TablerIcon }[] = [
  { id: "ask", icon: IconLock },
  { id: "edits", icon: IconPencil },
  { id: "full", icon: IconBolt },
];

type AgentProps = {
  settings: SettingsShape | null;
  agents: AgentInfo[] | null;
  patch: (change: SettingsPatch) => Promise<boolean>;
  error: string | null;
};

function Agent({ settings, agents, patch, error }: AgentProps) {
  const chosen = agents?.find((agent) => agent.id === settings?.agent) ?? null;
  return (
    <Well title="Agent">
      <div className="agents" role="radiogroup" aria-label="Agent">
        {agents?.map((agent) => {
          const on = agent.id === settings?.agent;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a tile to press, one for each agent.
            <button
              key={agent.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={agent.name}
              className={on ? "agent sticker press on" : "agent sticker press"}
              title={agent.ok ? agent.name : `${agent.name}: ${agent.reason ?? "not installed"}`}
              disabled={!agent.ok}
              onClick={() => !on && void patch({ agent: agent.id, model: null })}
            >
              <I of={IconRobot} />
              <span className="name">{agent.name}</span>
              <span className="note">{agent.ok ? agent.version : agent.reason}</span>
            </button>
          );
        })}
      </div>
      <div className="pair-fields">
        <label className="field">
          <span>Model</span>
          <select
            value={settings?.model ?? ""}
            disabled={!settings}
            onChange={(event) => void patch({ model: event.target.value || null })}
          >
            <option value="">default</option>
            {chosen?.models.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
            {settings?.model && !chosen?.models.includes(settings.model) && (
              <option value={settings.model}>{settings.model}</option>
            )}
          </select>
        </label>
        <div className="field">
          <span id="permission-caption">Permission</span>
          <div className="perms" role="radiogroup" aria-labelledby="permission-caption">
            {permissions.map(({ id, icon }) => (
              <Choice
                key={id}
                label={id}
                icon={icon}
                on={settings?.permission === id}
                onPress={() => void patch({ permission: id })}
              />
            ))}
          </div>
        </div>
      </div>
      {error && <Slip>{error}</Slip>}
    </Well>
  );
}

type ChoiceProps = { label: string; icon: TablerIcon; on: boolean; onPress: () => void };

/** One of a few choices (the permission, the theme): a chip with its icon alone. */
function Choice({ label, icon, on, onPress }: ChoiceProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a chip to press, one of a few, as in the task box.
    <button
      type="button"
      role="radio"
      aria-checked={on}
      className={on ? "chip sky press" : "chip press"}
      title={label}
      aria-label={label}
      onClick={onPress}
    >
      <I of={icon} />
    </button>
  );
}

// ── Folders ─────────────────────────────────────────────────────────────────

type FoldersProps = {
  settings: SettingsShape | null;
  home: string | null;
  patch: (change: SettingsPatch) => Promise<boolean>;
  onChange: (settings: SettingsShape) => void;
};

function Folders({ settings, home, patch, onChange }: FoldersProps) {
  const [picking, setPicking] = useState(false);
  const folders = settings?.folders ?? [];
  return (
    <Well title="Folders">
      {folders.length > 0 && (
        <ul className="items">
          {folders.map((folder) => (
            <li key={folder} className="item">
              <span className="picture sticker">
                <I of={IconFolder} />
              </span>
              <span className="what" title={folder}>
                {short(folder, home)}
              </span>
              <button
                type="button"
                className="sq small sticker press"
                title={`Forget ${folder}`}
                aria-label={`Forget ${folder}`}
                onClick={() => void patch({ folders: folders.filter((one) => one !== folder) })}
              >
                <I of={IconX} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="more sticker press"
        title="Add a folder"
        aria-label="Add a folder"
        disabled={!settings}
        onClick={() => setPicking(true)}
      >
        <I of={IconPlus} />
      </button>
      {picking && (
        <FolderPicker
          onClose={() => setPicking(false)}
          onChoose={() => {
            // The picker saved the folder; read the settings as they are now.
            setPicking(false);
            void api.settings().then(onChange, () => {});
          }}
        />
      )}
    </Well>
  );
}

// ── Extensions ──────────────────────────────────────────────────────────────

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * What an installed extension adds, in dim words: "a page · 2 artifact kinds". While it is off
 * (unit S37) the same words, which the desk knows from the last time it was on (`wouldAdd`), or
 * "Off" when it does not know; nothing while it is on and did not load (its error says why).
 */
export function addsWords(extension: ExtensionInfo): string {
  if (!extension.installed) return "";
  const adds = !extension.enabled ? extension.wouldAdd : extension.error ? null : extension.adds;
  if (!adds) return extension.enabled ? "" : "Off";
  const { kinds, agents } = adds;
  const words = [
    extension.view && "a page",
    kinds > 0 && counted(kinds, "artifact kind"),
    agents > 0 && counted(agents, "agent"),
  ]
    .filter(Boolean)
    .join(" · ");
  return words === "" && !extension.enabled ? "Off" : words;
}

/**
 * Its icon, drawn in the words' colour as a kind's icon is (unit S27), so a black mark shows in
 * the dark theme too; a puzzle piece when it has none.
 */
function Picture({ extension }: { extension: ExtensionInfo }) {
  const style = extension.icon
    ? ({ "--kind-icon": `url("${extension.icon}")` } as CSSProperties)
    : undefined;
  return (
    <span className="picture sticker">
      {style ? (
        <span className="i kind-icon" aria-hidden="true" style={style} />
      ) : (
        <I of={IconPuzzle} />
      )}
    </span>
  );
}

/**
 * Its name and version, what it does, and (installed) what it adds. The line of what it adds is
 * always there for one installed, on or off, so the row keeps its height when it is switched and
 * the switch stays under the mouse (unit S37); off, its words are dimmer.
 */
function About({ extension }: { extension: ExtensionInfo }) {
  const adds = addsWords(extension);
  return (
    <span className="what stacked" title={extension.path}>
      <span className="name">
        {extension.name} <small>{extension.version}</small>
      </span>
      {/* Cut to one line, so its title holds it whole (S29's review). */}
      {extension.description && (
        <span className="description" title={extension.description}>
          {extension.description}
        </span>
      )}
      {extension.installed && (
        <span
          className={extension.enabled ? "adds" : "adds off"}
          title={adds === "" || adds === "Off" ? undefined : adds}
        >
          {adds || "\u00a0"}
        </span>
      )}
    </span>
  );
}

/**
 * Extensions (unit S27): those installed, each with its switch and ✕; those Spot ships that are
 * not, each with Install; then adding one from a folder, with what that means.
 */
function Extensions({ extensions }: { extensions: ExtensionInfo[] }) {
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const installed = extensions.filter((one) => one.installed);
  const available = extensions.filter((one) => !one.installed);

  const act = async (work: () => Promise<unknown>) => {
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (path.trim() === "" || busy) return;
    setBusy(true);
    if (await act(() => api.addExtension(path.trim()))) setPath("");
    setBusy(false);
  };

  return (
    <Well title="Extensions">
      <h3 className="sub">Installed</h3>
      {installed.length === 0 ? (
        <p className="none">None yet.</p>
      ) : (
        <ul className="items" aria-label="Installed">
          {installed.map((extension) => (
            <li key={extension.path} className="item extension">
              <Picture extension={extension} />
              <About extension={extension} />
              <button
                type="button"
                role="switch"
                aria-checked={extension.enabled}
                className={extension.enabled ? "switch on" : "switch"}
                title={
                  extension.enabled ? `Switch ${extension.name} off` : `Switch ${extension.name} on`
                }
                aria-label={extension.name}
                // A second extension with one id cannot be on: the first has the id.
                disabled={extension.error === DUPLICATE_EXTENSION}
                onClick={() =>
                  void act(() => api.switchExtension(extension.id, !extension.enabled))
                }
              >
                <span className="knob" />
              </button>
              <button
                type="button"
                className="sq small sticker press"
                title={`Remove ${extension.name}`}
                aria-label={`Remove ${extension.name}`}
                onClick={() => void act(() => api.removeExtension(extension.id))}
              >
                <I of={IconX} />
              </button>
              {extension.error && <p className="trouble">{extension.error}</p>}
            </li>
          ))}
        </ul>
      )}
      {available.length > 0 && (
        <>
          <h3 className="sub">Available</h3>
          <ul className="items" aria-label="Available">
            {available.map((extension) => (
              <li key={extension.path} className="item extension">
                <Picture extension={extension} />
                <About extension={extension} />
                <button
                  type="button"
                  className="chip press install"
                  title={`Install ${extension.name}`}
                  aria-label={`Install ${extension.name}`}
                  onClick={() => void act(() => api.installExtension(extension.id))}
                >
                  Install
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="sub">Add from a folder</h3>
      <form className="adding" onSubmit={add}>
        <input
          className="path"
          value={path}
          placeholder="/path/to/an/extension"
          aria-label="An extension's folder"
          onChange={(event) => setPath(event.target.value)}
        />
        <button
          type="submit"
          className="round go sticker press"
          title="Add the extension"
          aria-label="Add the extension"
          disabled={path.trim() === "" || busy}
        >
          <I of={IconPlus} />
        </button>
      </form>
      <p className="warning">
        An extension runs with your own rights: it can use your agents, read and write your files
        and start programs. Add only one you would run yourself.
      </p>
      {error && <Slip>{error}</Slip>}
    </Well>
  );
}
