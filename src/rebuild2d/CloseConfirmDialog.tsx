import { Save, TriangleAlert } from "lucide-react";
import { t, useLocale } from "./i18n";
import { Modal } from "./Modal";

type Props = {
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
};

export function CloseConfirmDialog({ saving, onSave, onDiscard, onCancel }: Props) {
  useLocale();
  return <Modal label={t("저장하지 않은 변경 사항")} className="hd2-dialog hd2-confirm-dialog" onClose={onCancel}>
    <header><TriangleAlert size={16} /><strong>{t("저장하지 않은 변경 사항")}</strong></header>
    <div className="hd2-dialog-body">
      <p>{t("저장하지 않은 변경 사항이 있습니다. 저장하고 종료하시겠습니까?")}</p>
    </div>
    <footer>
      <button type="button" disabled={saving} onClick={onDiscard}>{t("저장 안 함")}</button>
      <button type="button" disabled={saving} onClick={onCancel}>{t("취소")}</button>
      <button type="button" className="is-primary" disabled={saving} onClick={onSave}><Save size={13} />{saving ? t("저장 중...") : t("저장 후 종료")}</button>
    </footer>
  </Modal>;
}
