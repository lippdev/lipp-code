// T3 0.1.18 exposes instance identity in component props, not the model's aria-label.
// Resolve the mounted branch because the DOM pointer can reference the previous render.
export function propsOf(node, matches) {
  const key = Object.keys(node ?? {}).find((k) => k.startsWith("__reactFiber$"));
  if (!key) return null;
  let fiber = node[key];
  let root = fiber;
  while (root?.return) root = root.return;
  if (root?.stateNode?.current === root?.alternate && root?.alternate) fiber = fiber.alternate;
  for (let i = 0; fiber && i < 30; i++, fiber = fiber.return) {
    if (fiber.memoizedProps && matches(fiber.memoizedProps)) return fiber.memoizedProps;
  }
  return null;
}
