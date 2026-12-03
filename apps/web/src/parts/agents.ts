import { useEffect, useState } from "react";
import { api } from "../api.ts";

/** Each agent's name by its id (`GET /api/agents`), read once; an agent not listed goes by its id. */
export function useAgentNames(): (id: string) => string {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    api.agents().then(
      (all) => live && setNames(Object.fromEntries(all.map((agent) => [agent.id, agent.name]))),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  return (id) => names[id] ?? id;
}
