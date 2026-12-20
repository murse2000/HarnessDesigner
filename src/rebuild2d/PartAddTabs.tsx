import { t, useLocale } from "./i18n";

export type PartAddKind = "housing" | "wire" | "cable";

export function PartAddTabs({ active, onChange }: { active: PartAddKind; onChange: (kind: PartAddKind) => void }) {
  useLocale();
  return <nav className="hd2-part-add-tabs" aria-label={t("추가할 부품 종류")}>
    <button type="button" className={active === "housing" ? "is-selected" : ""} onClick={() => onChange("housing")}>{t("커넥터")}</button>
    <button type="button" className={active === "wire" ? "is-selected" : ""} onClick={() => onChange("wire")}>{t("단선")}</button>
    <button type="button" className={active === "cable" ? "is-selected" : ""} onClick={() => onChange("cable")}>{t("멀티코어 케이블")}</button>
  </nav>;
}
