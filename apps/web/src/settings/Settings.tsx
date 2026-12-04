import {
  type AgentInfo,
  type Avatar,
  type Colour,
  colours,
  DUPLICATE_PLUGIN,
  type Permission,
  type PluginInfo,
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
  IconX,
  type TablerIcon,
} from "@tabler/icons-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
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
 * face), Theme (dark or light, kept in this browser), Hub (the address and whether it is reached),
 * Agent (which agent, its model, the permission), Folders (the saved folders) and Plugins; in three
 * columns (You, Theme, Hub; Agent; Folders, Plugins) when the page area is 1300px wide or more, in
 * two (You, Theme, Hub, Agent; Folders, Plugins) from 860px, in one otherwise. Before joining, only the Hub well shows, with the
 * address, invite and name fields and the join button.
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
  const plugins = useDesk((desk) => desk.plugins);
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: a plugin switched on or off may bring or take an agent, so the agents are read again when the plugins change.
  useEffect(() => {
    let live = true;
    api.agents().then(
      (all) => live && setAgents(all),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, [plugins]);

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
        <Plugins plugins={plugins} />
      </div>
    </div>
  );
}

// ── You ─────────────────────────────────────────────────────────────────────

/** A new seed for the dice: a few random letters. */
const newSeed = () => Math.random().toString(36).slice(2, 10);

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

  return (
    <Well title="You">
      <div className="me">
        <span className="portrait">
          <Face avatar={me.avatar} large />
          <button
            type="button"
            className="sq small sticker press dice"
            title="New face"
            aria-label="New face"
            onClick={() => void save({ avatar: { seed: newSeed(), colour: me.avatar.colour } })}
          >
            <I of={IconDice5} />
          </button>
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
                  colour !== me.avatar.colour &&
                  void save({ avatar: { seed: me.avatar.seed, colour } })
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

// ── Plugins ─────────────────────────────────────────────────────────────────

function Plugins({ plugins }: { plugins: PluginInfo[] }) {
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    if (await act(() => api.addPlugin(path.trim()))) setPath("");
    setBusy(false);
  };

  return (
    <Well title="Plugins">
      {plugins.length > 0 && (
        <ul className="items">
          {plugins.map((plugin) => (
            <li key={plugin.path} className="item plugin">
              <span className="picture sticker">
                {plugin.icon ? <img src={plugin.icon} alt="" /> : <I of={IconPuzzle} />}
              </span>
              <span className="what" title={plugin.path}>
                {plugin.name} <small>{plugin.version}</small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={plugin.enabled}
                className={plugin.enabled ? "switch on" : "switch"}
                title={plugin.enabled ? `Switch ${plugin.name} off` : `Switch ${plugin.name} on`}
                aria-label={plugin.name}
                // A second plugin with one id cannot be on: the first has the id.
                disabled={plugin.error === DUPLICATE_PLUGIN}
                onClick={() => void act(() => api.switchPlugin(plugin.id, !plugin.enabled))}
              >
                <span className="knob" />
              </button>
              <button
                type="button"
                className="sq small sticker press"
                title={`Remove ${plugin.name}`}
                aria-label={`Remove ${plugin.name}`}
                onClick={() => void act(() => api.removePlugin(plugin.id))}
              >
                <I of={IconX} />
              </button>
              {plugin.error && <p className="trouble">{plugin.error}</p>}
            </li>
          ))}
        </ul>
      )}
      <form className="adding" onSubmit={add}>
        <input
          className="path"
          value={path}
          placeholder="/path/to/a/plugin"
          aria-label="A plugin's folder"
          onChange={(event) => setPath(event.target.value)}
        />
        <button
          type="submit"
          className="round go sticker press"
          title="Add the plugin"
          aria-label="Add the plugin"
          disabled={path.trim() === "" || busy}
        >
          <I of={IconPlus} />
        </button>
      </form>
      {error && <Slip>{error}</Slip>}
    </Well>
  );
}
