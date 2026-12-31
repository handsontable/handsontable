import React, {
  Dispatch,
  ReactPortal,
  forwardRef,
  Fragment,
  useImperativeHandle,
  useLayoutEffect,
  useState,
} from 'react';

export type RenderersPortalManagerRef = Dispatch<ReactPortal[]>;

interface RenderersPortalManagerProps {
  /**
   * Called after React committed the portals.
   */
  onCommit?: () => void;
}

/**
 * Component used to manage the renderer component portals.
 */
export const RenderersPortalManager = forwardRef<
  RenderersPortalManagerRef,
  RenderersPortalManagerProps
>(({ onCommit }, ref) => {
  const [portals, setPortals] = useState<ReactPortal[]>([]);

  useImperativeHandle(ref, () => setPortals);

  useLayoutEffect(() => {
    onCommit?.();
  });

  return (
    <Fragment>
      {portals}
    </Fragment>
  );
});
