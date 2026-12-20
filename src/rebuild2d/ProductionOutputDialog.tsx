import { FileDown, FileSpreadsheet, FileText, Table2 } from "lucide-react";
import { useMemo } from "react";
import { t, useLocale } from "./i18n";
import { Modal } from "./Modal";
import type { Project2D } from "./model";
import { buildProductionData } from "./productionOutputs";

export type ProductionExportKind = "bomCsv" | "cutCsv" | "pinCsv" | "xlsx" | "dxf" | "svg";

type Props = {
  project: Project2D;
  busy: boolean;
  onExport: (kind: ProductionExportKind) => void;
  onClose: () => void;
};

export function ProductionOutputDialog({ project, busy, onExport, onClose }: Props) {
  useLocale();
  const data = useMemo(() => buildProductionData(project), [project]);
  const options: Array<{ kind: ProductionExportKind; label: string; detail: string; icon: typeof FileDown }> = [
    { kind: "bomCsv", label: t("BOM CSV"), detail: t("{count}개 품목", { count: data.bom.length }), icon: Table2 },
    { kind: "cutCsv", label: t("컷리스트 CSV"), detail: t("{count}개 전선", { count: data.cutList.length }), icon: FileText },
    { kind: "pinCsv", label: t("핀맵 CSV"), detail: t("{count}개 연결", { count: data.pinMap.length }), icon: Table2 },
    { kind: "xlsx", label: t("생산 데이터 XLSX"), detail: t("BOM·컷리스트·핀맵 3시트"), icon: FileSpreadsheet },
    { kind: "dxf", label: t("현재 시트 DXF"), detail: t("활성 하네스 도면"), icon: FileDown },
    { kind: "svg", label: t("현재 시트 SVG"), detail: t("활성 하네스 도면"), icon: FileDown },
  ];
  return <Modal label={t("생산 출력")} className="hd2-dialog hd2-production-dialog" onClose={onClose}>
    <header><FileSpreadsheet size={16} /><strong>{t("생산 출력")}</strong><span>{t("BOM·컷리스트·핀맵과 도면을 파일로 내보냅니다.")}</span></header>
    <div className="hd2-dialog-body hd2-production-body">
      <dl className="hd2-production-summary">
        <div><dt>{t("하네스")}</dt><dd>{data.summary.harnesses}</dd></div>
        <div><dt>{t("부품")}</dt><dd>{data.summary.components}</dd></div>
        <div><dt>{t("연결")}</dt><dd>{data.summary.connections}</dd></div>
        <div><dt>{t("케이블")}</dt><dd>{data.summary.cableRuns}</dd></div>
        <div><dt>{t("전선 길이")}</dt><dd>{Math.round(data.summary.totalWireLengthMm)} mm</dd></div>
        <div><dt>{t("케이블 길이")}</dt><dd>{Math.round(data.summary.totalCableLengthMm)} mm</dd></div>
      </dl>
      <div className="hd2-production-options">
        {options.map((option) => {
          const Icon = option.icon;
          return <button key={option.kind} type="button" disabled={busy} onClick={() => onExport(option.kind)}>
            <Icon size={15} />
            <span><strong>{option.label}</strong><small>{option.detail}</small></span>
          </button>;
        })}
      </div>
    </div>
    <footer><span>{busy ? t("내보내는 중...") : ""}</span><button type="button" onClick={onClose}>{t("닫기")}</button></footer>
  </Modal>;
}
