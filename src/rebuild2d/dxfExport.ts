import { connectorBounds, endpointPosition, pinPosition, sampleRoutedPath } from "./geometry";
import type { DrawingAnnotation2D, Harness2D, Point2D } from "./model";

const LAYERS = ["CONNECTOR", "PIN", "WIRE", "CABLE_CORE", "ANNOTATION", "TEXT"] as const;

function num(value: number): string {
  return Number.isFinite(value) ? value.toFixed(4).replace(/\.?0+$/, "") || "0" : "0";
}

function dxfText(value: string): string {
  return value.replaceAll("\r", " ").replaceAll("\n", " ").slice(0, 240);
}

class DxfBuilder {
  private entities: string[] = [];

  pair(code: number, value: string | number) {
    this.entities.push(String(code), String(value));
  }

  line(from: Point2D, to: Point2D, layer: string) {
    this.pair(0, "LINE");
    this.pair(8, layer);
    this.pair(10, num(from.x));
    this.pair(20, num(from.y));
    this.pair(30, 0);
    this.pair(11, num(to.x));
    this.pair(21, num(to.y));
    this.pair(31, 0);
  }

  rectangle(x: number, y: number, width: number, height: number, layer: string) {
    const bottomLeft = { x, y };
    const bottomRight = { x: x + width, y };
    const topRight = { x: x + width, y: y + height };
    const topLeft = { x, y: y + height };
    this.line(bottomLeft, bottomRight, layer);
    this.line(bottomRight, topRight, layer);
    this.line(topRight, topLeft, layer);
    this.line(topLeft, bottomLeft, layer);
  }

  circle(center: Point2D, radius: number, layer: string) {
    this.pair(0, "CIRCLE");
    this.pair(8, layer);
    this.pair(10, num(center.x));
    this.pair(20, num(center.y));
    this.pair(30, 0);
    this.pair(40, num(radius));
  }

  text(position: Point2D, value: string, height: number, layer: string) {
    if (!value.trim()) return;
    this.pair(0, "TEXT");
    this.pair(8, layer);
    this.pair(10, num(position.x));
    this.pair(20, num(position.y));
    this.pair(30, 0);
    this.pair(40, num(height));
    this.pair(1, dxfText(value));
  }

  build(): string {
    const header = [
      0, "SECTION", 2, "HEADER",
      9, "$ACADVER", 1, "AC1015",
      9, "$INSUNITS", 70, 4,
      0, "ENDSEC",
      0, "SECTION", 2, "TABLES",
      0, "TABLE", 2, "LAYER", 70, LAYERS.length,
    ];
    for (const layer of LAYERS) {
      header.push(0, "LAYER", 2, layer, 70, 0, 62, 7, 6, "CONTINUOUS");
    }
    header.push(0, "ENDTAB", 0, "ENDSEC");
    return [...header, 0, "SECTION", 2, "ENTITIES", ...this.entities, 0, "ENDSEC", 0, "EOF"].map(String).join("\r\n") + "\r\n";
  }
}

function addAnnotation(builder: DxfBuilder, annotation: DrawingAnnotation2D) {
  const center = { x: annotation.position.x + annotation.width / 2, y: annotation.position.y + annotation.height / 2 };
  if (annotation.kind === "rectangle" || annotation.kind === "image" || annotation.kind === "step") {
    builder.rectangle(annotation.position.x, annotation.position.y, annotation.width, annotation.height, "ANNOTATION");
  } else if (annotation.kind === "ellipse") {
    const radiusX = Math.abs(annotation.width) / 2;
    const radiusY = Math.abs(annotation.height) / 2;
    const points = Array.from({ length: 33 }, (_, index) => {
      const angle = index / 32 * Math.PI * 2;
      return { x: center.x + Math.cos(angle) * radiusX, y: center.y + Math.sin(angle) * radiusY };
    });
    for (let index = 1; index < points.length; index += 1) builder.line(points[index - 1], points[index], "ANNOTATION");
  }
  if (annotation.text) {
    builder.text({ x: annotation.position.x, y: annotation.position.y + annotation.height / 2 }, annotation.text, Math.max(1.5, annotation.fontSize), "TEXT");
  }
}

export function exportHarnessDxf(harness: Harness2D): string {
  const builder = new DxfBuilder();
  for (const component of harness.components) {
    const placement = harness.drawing.componentPlacements[component.id];
    if (!placement) continue;
    const bounds = connectorBounds(component, placement);
    builder.rectangle(bounds.x, bounds.y, bounds.width, bounds.height, "CONNECTOR");
    builder.text({ x: bounds.x, y: bounds.y - 3 }, `${component.reference} ${component.name}`.trim(), 2.5, "TEXT");
    for (const pin of component.pins) {
      builder.circle(pinPosition(component, placement, pin.id), 0.8, "PIN");
    }
  }
  for (const connection of harness.connections) {
    const from = endpointPosition(harness, connection.from);
    const to = endpointPosition(harness, connection.to);
    const route = harness.drawing.connectionRoutes?.[connection.id]?.point;
    const points = sampleRoutedPath(from, to, route, 12);
    const layer = connection.kind === "cableCore" ? "CABLE_CORE" : "WIRE";
    for (let index = 1; index < points.length; index += 1) builder.line(points[index - 1], points[index], layer);
    const midpoint = points[Math.floor(points.length / 2)];
    builder.text(midpoint, connection.reference, 1.8, "TEXT");
  }
  for (const annotation of harness.drawing.annotations ?? []) addAnnotation(builder, annotation);
  return builder.build();
}
