import {
  setComponentLabelPlacement,
  setComponentPinSide,
  setComponentRotation,
  updateCableHeatShrink,
  updateCableRun,
  updateCableRunStripLength,
  updateComponent,
  updateConnection,
  updateConnectionStripLength,
  updateDrawingAnnotation,
  updateDrawingTitleBlock,
  updateHarnessMetadata,
  updatePin,
  updateProjectMetadata,
  type CableHeatShrink2D,
  type ComponentRotation2D,
  type DrawingAnnotation2D,
  type DrawingAnnotationKind2D,
  type Project2D,
} from "./model";
import { displayLength, storedLength, type LengthUnit2D } from "./settings";
import { joinWireColor, splitWireColor, WIRE_COLOR_CODES } from "./wireColor";
import { t, useLocale } from "./i18n";

type InspectorProps = {
  project: Project2D;
  harnessId: string;
  selectedComponent: Project2D["harnesses"][number]["components"][number] | undefined;
  selectedConnection: Project2D["harnesses"][number]["connections"][number] | undefined;
  selectedCableRun: Project2D["harnesses"][number]["cableRuns"][number] | undefined;
  selectedHeatShrink: CableHeatShrink2D | undefined;
  selectedAnnotation: DrawingAnnotation2D | undefined;
  lengthUnit: LengthUnit2D;
  onChange: (update: (project: Project2D) => Project2D) => void;
  onApplyCommonMetadata: () => void;
  onEditStepDrawing: () => void;
};

export function Inspector({ project, harnessId, selectedComponent, selectedConnection, selectedCableRun, selectedHeatShrink, selectedAnnotation, lengthUnit, onChange, onApplyCommonMetadata, onEditStepDrawing }: InspectorProps) {
  useLocale();
  const harness = project.harnesses.find((item) => item.id === harnessId)!;
  if (selectedHeatShrink) {
    const cableRun = harness.cableRuns.find((item) => item.id === selectedHeatShrink.cableRunId);
    return <aside className="hd2-inspector">
      <h2>{t("속성")} <span>HEAT SHRINK</span></h2>
      <InspectorField label={t("참조")} value={selectedHeatShrink.reference} onChange={(reference) => onChange((current) => updateCableHeatShrink(current, harnessId, selectedHeatShrink.id, { reference }))} />
      <InspectorField label={t("표시 텍스트")} value={selectedHeatShrink.text || selectedHeatShrink.reference} onChange={(text) => onChange((current) => updateCableHeatShrink(current, harnessId, selectedHeatShrink.id, { text }))} />
      <InspectorField label={t("적용 케이블")} value={cableRun?.reference ?? "—"} onChange={() => {}} readOnly />
      <InspectorColor label={t("튜브 색상")} value={selectedHeatShrink.color} onChange={(color) => onChange((current) => updateCableHeatShrink(current, harnessId, selectedHeatShrink.id, { color }))} />
      <InspectorColor label={t("글자 색상")} value={selectedHeatShrink.textColor || "#ffffff"} onChange={(textColor) => onChange((current) => updateCableHeatShrink(current, harnessId, selectedHeatShrink.id, { textColor }))} />
      <div className="hd2-engine-note"><strong>{t("경로 종속 수축튜브")}</strong><p>{t("텍스트를 더블클릭해 직접 수정합니다. 몸체와 텍스트는 케이블 곡률을 따릅니다.")}</p></div>
    </aside>;
  }
  if (selectedAnnotation) {
    const update = (changes: Partial<Omit<DrawingAnnotation2D, "id" | "kind">>) => onChange((current) => updateDrawingAnnotation(current, harnessId, selectedAnnotation.id, changes));
    const hasText = selectedAnnotation.kind === "label" || selectedAnnotation.kind === "text";
    const hasFill = selectedAnnotation.kind === "label" || selectedAnnotation.kind === "rectangle" || selectedAnnotation.kind === "ellipse";
    const hasStroke = selectedAnnotation.kind !== "text" && selectedAnnotation.kind !== "image";
    const isStep = selectedAnnotation.kind === "step";
    return <aside className="hd2-inspector">
      <h2>{t("속성")} <span>{annotationKindLabel(selectedAnnotation.kind)}</span></h2>
      {hasText && <InspectorField label={t("텍스트")} value={selectedAnnotation.text} onChange={(text) => update({ text })} />}
      <InspectorNumber label="X" value={selectedAnnotation.position.x} onChange={(x) => update({ position: { ...selectedAnnotation.position, x } })} />
      <InspectorNumber label="Y" value={selectedAnnotation.position.y} onChange={(y) => update({ position: { ...selectedAnnotation.position, y } })} />
      <InspectorNumber label={t("너비")} value={selectedAnnotation.width} minimum={10} onChange={(width) => update({ width })} />
      <InspectorNumber label={t("높이")} value={selectedAnnotation.height} minimum={10} onChange={(height) => update({ height })} />
      {isStep && <InspectorNumber label={t("회전 각도")} value={selectedAnnotation.rotation ?? 0} onChange={(rotation) => update({ rotation: ((rotation % 360) + 360) % 360 })} />}
      {hasText && <InspectorNumber label={t("글자 크기")} value={selectedAnnotation.fontSize} minimum={6} onChange={(fontSize) => update({ fontSize })} />}
      {hasText && <InspectorColor label={t("글자 색상")} value={selectedAnnotation.textColor} onChange={(textColor) => update({ textColor })} />}
      {hasFill && <InspectorColor label={t("채우기 색상")} value={selectedAnnotation.fillColor} onChange={(fillColor) => update({ fillColor })} />}
      {hasStroke && <InspectorColor label={t("선 색상")} value={selectedAnnotation.strokeColor} onChange={(strokeColor) => update({ strokeColor })} />}
      {isStep && <><button type="button" className="hd2-inspector-action" onClick={onEditStepDrawing}>{t("STEP 도면 수정")}</button><InspectorColor label={t("색상 보정")} value={selectedAnnotation.tintColor ?? "#6f96a8"} onChange={(tintColor) => update({ tintColor })} /><button type="button" className="hd2-inspector-action" onClick={() => update({ tintColor: undefined })}>{t("원본 표면 색상")}</button></>}
      <div className="hd2-engine-note"><strong>도면 배치</strong><p>{isStep ? t("객체를 끌어 이동하고 크기 핸들과 청록색 회전 핸들을 사용합니다. R 키는 90° 회전합니다.") : t("요소를 끌어 이동하고 오른쪽 아래 핸들을 끌어 크기를 조정합니다.")}</p></div>
    </aside>;
  }
  if (selectedComponent) {
    const placement = harness.drawing.componentPlacements[selectedComponent.id];
    return <aside className="hd2-inspector">
      <h2>{t("속성")} <span>CONNECTOR</span></h2>
      <InspectorField label={t("참조")} value={selectedComponent.reference} onChange={(value) => onChange((current) => updateComponent(current, harnessId, selectedComponent.id, { reference: value }))} />
      <InspectorField label={t("파트명")} value={selectedComponent.name} onChange={(value) => onChange((current) => updateComponent(current, harnessId, selectedComponent.id, { name: value }))} />
      <InspectorField label={t("파트번호")} value={selectedComponent.partNumber} onChange={(value) => onChange((current) => updateComponent(current, harnessId, selectedComponent.id, { partNumber: value }))} />
      <InspectorField label={t("제조사")} value={selectedComponent.manufacturer} onChange={(value) => onChange((current) => updateComponent(current, harnessId, selectedComponent.id, { manufacturer: value }))} />
      <label className="hd2-field"><span>{t("핀 접속면")}</span><select value={placement.pinSide} onChange={(event) => onChange((current) => setComponentPinSide(current, harnessId, selectedComponent.id, event.target.value as "left" | "right"))}><option value="left">{t("왼쪽")}</option><option value="right">{t("오른쪽")}</option></select></label>
      <label className="hd2-field"><span>{t("회전")}</span><select aria-label={t("커넥터 회전")} value={placement.rotation ?? 0} onChange={(event) => onChange((current) => setComponentRotation(current, harnessId, selectedComponent.id, Number(event.target.value) as ComponentRotation2D))}><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label>
      <div className="hd2-engine-note"><strong>{t("표시 배율")} · {Math.round((placement.displayScale ?? 1) * 100)}%</strong><p>{t("도면에서 커넥터를 선택한 뒤 오른쪽 아래 핸들을 끌어 조정합니다.")}</p></div>
      <label className="hd2-field"><span>{t("참조 라벨 각도")}</span><input aria-label={t("참조 라벨 각도")} type="number" step="1" value={placement.referenceLabel?.rotation ?? 0} onChange={(event) => onChange((current) => setComponentLabelPlacement(current, harnessId, selectedComponent.id, "referenceLabel", { rotation: Number(event.target.value) }))} /></label>
      <label className="hd2-field"><span>{t("이름 라벨 각도")}</span><input aria-label={t("이름 라벨 각도")} type="number" step="1" value={placement.nameLabel?.rotation ?? 0} onChange={(event) => onChange((current) => setComponentLabelPlacement(current, harnessId, selectedComponent.id, "nameLabel", { rotation: Number(event.target.value) }))} /></label>
      <div className="hd2-engine-note"><strong>{t("라벨 위치")}</strong><p>{t("도면의 참조/이름 라벨을 마우스로 끌어 배치합니다.")}</p></div>
      <div className="hd2-pin-editor"><h3>PIN DEFINITION · {selectedComponent.pins.length}</h3>{selectedComponent.pins.map((pin) => <div key={pin.id}><input aria-label={t("{number}번 핀 번호", { number: pin.number })} value={pin.number} onChange={(event) => onChange((current) => updatePin(current, harnessId, selectedComponent.id, pin.id, { number: event.target.value }))} /><input aria-label={t("{number}번 핀 이름", { number: pin.number })} value={pin.name} onChange={(event) => onChange((current) => updatePin(current, harnessId, selectedComponent.id, pin.id, { name: event.target.value }))} /></div>)}</div>
    </aside>;
  }
  if (selectedCableRun) {
    const cableConnections = harness.connections.filter((connection) => connection.cableRunId === selectedCableRun.id);
    const fromStripLengthMm = cableConnections.find((connection) => connection.from.freeEnd)?.from.freeEnd?.stripLengthMm;
    const toStripLengthMm = cableConnections.find((connection) => connection.to.freeEnd)?.to.freeEnd?.stripLengthMm;
    return <aside className="hd2-inspector">
    <h2>{t("속성")} <span>MULTICORE CABLE</span></h2>
    <InspectorField label={t("케이블 참조")} value={selectedCableRun.reference} onChange={(value) => onChange((current) => updateCableRun(current, harnessId, selectedCableRun.id, { reference: value }))} />
    <InspectorField label={t("파트명")} value={selectedCableRun.name} onChange={() => {}} readOnly />
    <InspectorField label={t("파트번호")} value={selectedCableRun.partNumber} onChange={() => {}} readOnly />
    <InspectorNumberField label={t("길이")} unit={lengthUnit} value={selectedCableRun.lengthMm} onChange={(value) => onChange((current) => updateCableRun(current, harnessId, selectedCableRun.id, { lengthMm: value }))} />
    {fromStripLengthMm !== undefined && <InspectorNumber label={t("From 탈피 길이 (mm)")} value={fromStripLengthMm} minimum={0} onChange={(value) => onChange((current) => updateCableRunStripLength(current, harnessId, selectedCableRun.id, "from", value))} />}
    {toStripLengthMm !== undefined && <InspectorNumber label={t("To 탈피 길이 (mm)")} value={toStripLengthMm} minimum={0} onChange={(value) => onChange((current) => updateCableRunStripLength(current, harnessId, selectedCableRun.id, "to", value))} />}
    <div className="hd2-engine-note"><strong>{selectedCableRun.cores.length} CORE · Ø{selectedCableRun.outerDiameterMm} mm</strong><p>{t("외피는 cableRunId가 같은 사용 코어만 묶어 표시합니다.")}</p></div>
  </aside>;
  }
  if (selectedConnection) {
    const color = splitWireColor(selectedConnection.color);
    return <aside className="hd2-inspector">
    <h2>{t("속성")} <span>WIRE</span></h2>
    <InspectorField label={t("전선 참조")} value={selectedConnection.reference} onChange={(value) => onChange((current) => updateConnection(current, harnessId, selectedConnection.id, { reference: value }))} />
    <label className="hd2-field"><span>{t("기본 색상")}</span><select value={color.primary} onChange={(event) => onChange((current) => updateConnection(current, harnessId, selectedConnection.id, { color: joinWireColor(event.target.value, color.secondary) }))}>{WIRE_COLOR_CODES.map((item) => <option key={item}>{item}</option>)}</select></label>
    <label className="hd2-field"><span>{t("보조 색상")}</span><select value={color.secondary} onChange={(event) => onChange((current) => updateConnection(current, harnessId, selectedConnection.id, { color: joinWireColor(color.primary, event.target.value) }))}><option value="">{t("없음")}</option>{WIRE_COLOR_CODES.map((item) => <option key={item}>{item}</option>)}</select></label>
    <InspectorField label={t("규격")} value={selectedConnection.gauge} onChange={(value) => onChange((current) => updateConnection(current, harnessId, selectedConnection.id, { gauge: value }))} />
    <InspectorNumberField label={t("길이")} unit={lengthUnit} value={selectedConnection.lengthMm} onChange={(value) => onChange((current) => updateConnection(current, harnessId, selectedConnection.id, { lengthMm: value }))} />
    {selectedConnection.from.freeEnd && <InspectorNumber label={t("From 탈피 길이 (mm)")} value={selectedConnection.from.freeEnd.stripLengthMm} minimum={0} onChange={(value) => onChange((current) => updateConnectionStripLength(current, harnessId, selectedConnection.id, "from", value))} />}
    {selectedConnection.to.freeEnd && <InspectorNumber label={t("To 탈피 길이 (mm)")} value={selectedConnection.to.freeEnd.stripLengthMm} minimum={0} onChange={(value) => onChange((current) => updateConnectionStripLength(current, harnessId, selectedConnection.id, "to", value))} />}
    <label className="hd2-field hd2-field--stack"><span>Notes</span><textarea value={selectedConnection.notes} onChange={(event) => onChange((current) => updateConnection(current, harnessId, selectedConnection.id, { notes: event.target.value }))} /></label>
  </aside>;
  }
  return <aside className="hd2-inspector">
    <h2>{t("속성")} <span>PROJECT / HARNESS</span></h2>
    <InspectorField label={t("프로젝트 번호")} value={project.projectNumber} onChange={(value) => onChange((current) => updateProjectMetadata(current, { projectNumber: value }))} />
    <InspectorField label={t("프로젝트 이름")} value={project.name} onChange={(value) => onChange((current) => updateProjectMetadata(current, { name: value }))} />
    <InspectorField label={t("하네스 파트번호")} value={harness.partNumber} onChange={(value) => onChange((current) => updateHarnessMetadata(current, harnessId, { partNumber: value }))} />
    <InspectorField label={t("하네스 이름")} value={harness.name} onChange={(value) => onChange((current) => updateHarnessMetadata(current, harnessId, { name: value }))} />
    <InspectorField label={t("리비전")} value={harness.revision} onChange={(value) => onChange((current) => updateHarnessMetadata(current, harnessId, { revision: value }))} />
    <InspectorField label={t("생성일")} value={harness.drawing.titleBlock?.createdDate ?? ""} onChange={(createdDate) => onChange((current) => updateDrawingTitleBlock(current, harnessId, { createdDate }))} />
    <InspectorField label={t("작성자")} value={harness.drawing.titleBlock?.createdBy ?? ""} onChange={(createdBy) => onChange((current) => updateDrawingTitleBlock(current, harnessId, { createdBy }))} />
    <InspectorField label={t("검토자")} value={harness.drawing.titleBlock?.reviewedBy ?? ""} onChange={(reviewedBy) => onChange((current) => updateDrawingTitleBlock(current, harnessId, { reviewedBy }))} />
    <InspectorField label={t("승인자")} value={harness.drawing.titleBlock?.approvedBy ?? ""} onChange={(approvedBy) => onChange((current) => updateDrawingTitleBlock(current, harnessId, { approvedBy }))} />
    <button type="button" className="hd2-inspector-action" onClick={onApplyCommonMetadata}>{t("현재 공통 정보를 전체 하네스에 적용")}</button>
    <div className="hd2-engine-note"><strong>{t("반복 입력 자동화")}</strong><p>{t("리비전·생성일·작성자·검토자·승인자를 전체 도면에 복사합니다. 새 하네스도 현재 값을 자동 상속합니다.")}</p></div>
  </aside>;
}

function InspectorField({ label, value, onChange, readOnly }: { label: string; value: string; onChange: (value: string) => void; readOnly?: boolean }) {
  return <label className="hd2-field"><span>{label}</span><input value={value} readOnly={readOnly} onChange={(event) => onChange(event.target.value)} /></label>;
}

function InspectorNumberField({ label, unit, value, onChange }: { label: string; unit: LengthUnit2D; value: number; onChange: (value: number) => void }) {
  return <label className="hd2-field"><span>{label} ({unit})</span><input type="number" min="0.01" step={unit === "in" ? "0.01" : "0.1"} value={Number(displayLength(value, unit).toFixed(unit === "in" ? 3 : 1))} onChange={(event) => onChange(storedLength(Number(event.target.value), unit))} /></label>;
}

function InspectorNumber({ label, value, minimum, onChange }: { label: string; value: number; minimum?: number; onChange: (value: number) => void }) {
  return <label className="hd2-field"><span>{label}</span><input type="number" min={minimum} step="1" value={Number(value.toFixed(2))} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}

function InspectorColor({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="hd2-field"><span>{label}</span><span className="hd2-color-field"><input aria-label={label} type="color" value={value} onChange={(event) => onChange(event.target.value)} /><code>{value.toUpperCase()}</code></span></label>;
}

export function annotationKindLabel(kind: DrawingAnnotationKind2D) {
  return { label: "LABEL", text: "TEXT", rectangle: "RECTANGLE", ellipse: "ELLIPSE", image: "IMAGE", step: "STEP" }[kind];
}
