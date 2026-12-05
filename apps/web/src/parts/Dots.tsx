/*
 * Three dots, hopping: the agent is still writing its answer, in a conversation (the ask panel).
 * They are not a state's icon (unit S32: Running is the ring, parts/StateTile.tsx); still for a
 * person who asks for less motion (tokens.css).
 */
export function Dots() {
  return (
    <span className="dots">
      <b />
      <b />
      <b />
    </span>
  );
}
