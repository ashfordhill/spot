import { useState } from "react";
import { api } from "../api.ts";
import { Slip } from "../parts/Slip.tsx";
import { useDesk } from "../store.ts";

/*
 * Settings until unit S6 builds it: the Hub well. Before joining, the three fields (address,
 * invite, name) and a join button; once joined, the hub's address and who I am there.
 */

export function Join() {
  const state = useDesk((desk) => desk.state);
  const [hubUrl, setHubUrl] = useState("");
  const [invite, setInvite] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state?.me) {
    return (
      <section className="well settings">
        <h2>Hub</h2>
        <p className="line">{state.hub.url}</p>
        <p className="line">{state.me.name}</p>
      </section>
    );
  }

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
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <form
      className="well settings"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) void join();
      }}
    >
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
