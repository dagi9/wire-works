import type { ComponentBoundsMm, ComponentKind, ComponentObject } from '../domain/components';
import { componentBoundsMm, componentCentreMm, isComponentObject, outlinePoints } from '../domain/components';
import type { ObjectId } from '../domain/ids';
import type { DomainObject } from '../domain/objects';
import type { Vec2 } from '../math/vector';

/**
 * E21 canvas projection for jewellery components.
 *
 * Components are drawn as a ghost fill plus a dashed outline *under* the wire, so
 * the wire always reads on top of the stone, bead, cavity or finding it works around.
 * The visual language is deliberately different from a drawn wire curve.
 */

export interface ComponentStyle {
  fill: string;
  fillOpacity: number;
  stroke: string;
  strokeDash: string;
}

export const COMPONENT_STYLES: Record<ComponentKind, ComponentStyle> = {
  stone: { fill: '#8fd3ff', fillOpacity: 0.16, stroke: '#6fb6ef', strokeDash: '4 3' },
  bead: { fill: '#ffd166', fillOpacity: 0.14, stroke: '#e0a63a', strokeDash: '3 2' },
  resin: { fill: '#7ee0a8', fillOpacity: 0.12, stroke: '#4fbf85', strokeDash: '6 3' },
  finding: { fill: '#c9a7ff', fillOpacity: 0.14, stroke: '#9b7bd4', strokeDash: '2 2' }
};

export interface RenderedComponent {
  id: ObjectId;
  kind: ComponentKind;
  name: string;
  /** Shape outline in world millimetres. */
  points: Vec2[];
  /** True when the shape is a closed region (filled). */
  closed: boolean;
  bounds: ComponentBoundsMm;
  centre: Vec2;
  style: ComponentStyle;
  /** Secondary geometry: the bead bore, the stone girdle, the finding hole. */
  innerPoints: Vec2[];
  visible: boolean;
}

function ellipsePoints(centre: Vec2, radiusX: number, radiusY: number, segments = 48): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    points.push({ x: centre.x + Math.cos(angle) * radiusX, y: centre.y + Math.sin(angle) * radiusY });
  }
  return points;
}

function rectanglePoints(centre: Vec2, width: number, height: number): Vec2[] {
  const hw = width / 2;
  const hh = height / 2;
  return [
    { x: centre.x - hw, y: centre.y - hh },
    { x: centre.x + hw, y: centre.y - hh },
    { x: centre.x + hw, y: centre.y + hh },
    { x: centre.x - hw, y: centre.y + hh }
  ];
}

/** Shape of a component without a traced outline, derived from its primitive dimensions. */
export function componentShapePoints(component: ComponentObject): { points: Vec2[]; closed: boolean } {
  if (component.outline && component.outline.curves.length > 0) {
    return { points: outlinePoints(component.outline), closed: true };
  }
  const { x, y } = component.position;
  switch (component.type) {
    case 'stone':
      return { points: rectanglePoints({ x, y }, component.widthMm, component.heightMm), closed: true };
    case 'bead':
      return { points: ellipsePoints({ x, y }, component.outerDiameterMm / 2, component.outerDiameterMm / 2), closed: true };
    case 'resin':
      return { points: rectanglePoints({ x, y }, component.widthMm, component.heightMm), closed: true };
    case 'finding':
      return { points: rectanglePoints({ x, y }, component.lengthMm, component.wireDiameterMm), closed: true };
  }
}

/** Secondary geometry drawn inside a component (bore, girdle or hole). */
export function componentInnerPoints(component: ComponentObject): Vec2[] {
  const centre = componentCentreMm(component);
  switch (component.type) {
    case 'bead':
      return ellipsePoints(centre, component.holeDiameterMm / 2, component.holeDiameterMm / 2, 32);
    case 'stone':
      return ellipsePoints(centre, component.widthMm / 2, component.heightMm / 2, 48);
    case 'finding':
      return component.holeDiameterMm
        ? ellipsePoints({ x: centre.x - component.lengthMm / 4, y: centre.y }, component.holeDiameterMm / 2, component.holeDiameterMm / 2, 24)
        : [];
    case 'resin':
      return [];
  }
}

/** Project the component objects of a project into drawable canvas shapes. */
export function projectComponents(objects: DomainObject[]): RenderedComponent[] {
  return objects.flatMap((object) => {
    if (!isComponentObject(object)) return [];
    const { points, closed } = componentShapePoints(object);
    return [
      {
        id: object.id,
        kind: object.type,
        name: object.name,
        points,
        closed,
        bounds: componentBoundsMm(object),
        centre: componentCentreMm(object),
        style: COMPONENT_STYLES[object.type],
        innerPoints: componentInnerPoints(object),
        visible: object.visible !== false
      }
    ];
  });
}
