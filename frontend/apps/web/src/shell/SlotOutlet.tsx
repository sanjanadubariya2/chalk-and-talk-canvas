import type { ShellSlot } from '@cat/contracts';
import { useSlot } from './use-slot';

/** Renders a slot's enabled contributions in order. Slots without content render nothing. */
export function SlotOutlet({ slot }: { slot: Exclude<ShellSlot, 'board.sidebar.right'> }) {
  const items = useSlot(slot);
  return (
    <>
      {items.map(({ id, component: Component }) => (
        <Component key={id} />
      ))}
    </>
  );
}
