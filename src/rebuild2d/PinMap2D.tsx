import type { PinEndpoint2D, Project2D } from "./model";
import { t, useLocale } from "./i18n";

export function PinMap({ project, harnessId, onSelect }: { project: Project2D; harnessId: string; onSelect: (id: string) => void }) {
  useLocale();
  const harness = project.harnesses.find((item) => item.id === harnessId)!;
  const endpointLabel = (endpoint: PinEndpoint2D) => {
    if (endpoint.freeEnd) return { reference: t("탈피 끝단"), pin: `${endpoint.freeEnd.stripLengthMm} mm` };
    const component = harness.components.find((item) => item.id === endpoint.componentId);
    const pin = component?.pins.find((item) => item.id === endpoint.pinId);
    return { reference: component?.reference ?? "?", pin: pin?.number ?? "?" };
  };
  return <section className="hd2-pin-map">
    <h2>PIN MAP <span>{harness.connections.length}</span></h2>
    <div className="hd2-pin-map-scroll"><table><thead><tr><th>Wire</th><th>From</th><th>Pin</th><th>To</th><th>Pin</th><th>Color</th><th>Gauge</th><th>Notes</th></tr></thead><tbody>
      {harness.connections.map((connection) => {
        const from = endpointLabel(connection.from);
        const to = endpointLabel(connection.to);
        return <tr key={connection.id} onClick={() => onSelect(connection.id)}><td>{connection.reference}</td><td>{from.reference}</td><td>{from.pin}</td><td>{to.reference}</td><td>{to.pin}</td><td>{connection.color}</td><td>{connection.gauge}</td><td>{connection.notes}</td></tr>;
      })}
      {harness.connections.length === 0 && <tr><td colSpan={8} className="hd2-empty-row">{t("핀을 드래그하여 연결하면 여기에 핀맵이 생성됩니다.")}</td></tr>}
    </tbody></table></div>
  </section>;
}
