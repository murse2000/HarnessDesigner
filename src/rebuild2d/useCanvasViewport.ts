import { useEffect, useState, type RefObject, type WheelEvent as ReactWheelEvent } from "react";
import { connectorBounds } from "./geometry";
import type { Harness2D, Point2D } from "./model";

export type Viewport = {
  zoom: number;
  pan: Point2D;
};

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));

export function useCanvasViewport(svgRef: RefObject<SVGSVGElement | null>, harness: Harness2D) {
  const [viewport, setViewport] = useState<Viewport>({ zoom: 1, pan: { x: 40, y: 40 } });
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = svgRef.current;
    if (!canvas) return;
    const measure = () => {
      const bounds = canvas.getBoundingClientRect();
      setCanvasSize({ width: bounds.width, height: bounds.height });
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [svgRef]);

  const toWorld = (clientX: number, clientY: number): Point2D => {
    const bounds = svgRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: (clientX - bounds.left - viewport.pan.x) / viewport.zoom,
      y: (clientY - bounds.top - viewport.pan.y) / viewport.zoom,
    };
  };

  const toScreen = (clientX: number, clientY: number): Point2D => {
    const bounds = svgRef.current?.getBoundingClientRect();
    return { x: clientX - (bounds?.left ?? 0), y: clientY - (bounds?.top ?? 0) };
  };

  const zoomBy = (factor: number) => {
    setViewport((current) => ({ ...current, zoom: clamp(current.zoom * factor, MIN_ZOOM, MAX_ZOOM) }));
  };

  const handleWheel = (event: ReactWheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const screen = toScreen(event.clientX, event.clientY);
    setViewport((current) => {
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      const nextZoom = clamp(current.zoom * Math.exp(-clamp(delta, -100, 100) * 0.00055), MIN_ZOOM, MAX_ZOOM);
      const worldX = (screen.x - current.pan.x) / current.zoom;
      const worldY = (screen.y - current.pan.y) / current.zoom;
      return {
        zoom: nextZoom,
        pan: { x: screen.x - worldX * nextZoom, y: screen.y - worldY * nextZoom },
      };
    });
  };

  const fitDrawing = () => {
    if (harness.components.length === 0 || !svgRef.current) {
      setViewport({ zoom: 1, pan: { x: 40, y: 40 } });
      return;
    }
    const positions = harness.components.map((component) => connectorBounds(component, harness.drawing.componentPlacements[component.id]));
    const minX = Math.min(...positions.map((item) => item.x));
    const minY = Math.min(...positions.map((item) => item.y));
    const maxX = Math.max(...positions.map((item) => item.x + item.width));
    const maxY = Math.max(...positions.map((item) => item.y + item.height));
    const bounds = svgRef.current.getBoundingClientRect();
    const zoom = clamp(Math.min((bounds.width - 100) / (maxX - minX), (bounds.height - 100) / (maxY - minY)), 0.25, 1.5);
    setViewport({
      zoom,
      pan: {
        x: (bounds.width - (maxX - minX) * zoom) / 2 - minX * zoom,
        y: (bounds.height - (maxY - minY) * zoom) / 2 - minY * zoom,
      },
    });
  };

  return { viewport, setViewport, canvasSize, toWorld, toScreen, handleWheel, zoomBy, fitDrawing };
}
