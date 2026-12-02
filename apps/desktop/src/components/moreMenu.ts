export interface MenuAnchor {
  bottom: number;
  right: number;
}

export interface MenuPoint {
  top: number;
  right: number;
}

/** 把菜单放在锚点正下方，右缘与锚点对齐，并保持在视口内。 */
export function placeMoreMenu(anchor: MenuAnchor, viewportWidth: number, gap: number): MenuPoint {
  return {
    top: anchor.bottom + gap,
    right: Math.max(0, viewportWidth - anchor.right),
  };
}
