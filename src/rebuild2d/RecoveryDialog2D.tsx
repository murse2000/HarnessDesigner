import { HardDrive, RotateCcw, Trash2 } from "lucide-react";
import { t, useLocale } from "./i18n";
import { Modal } from "./Modal";
import type { RecoverySnapshotInfo } from "./recovery";

type Props = {
  snapshots: RecoverySnapshotInfo[];
  busy: boolean;
  onRestore: (snapshot: RecoverySnapshotInfo) => void;
  onDelete: (snapshot: RecoverySnapshotInfo) => void;
  onClose: () => void;
};

export function RecoveryDialog2D({ snapshots, busy, onRestore, onDelete, onClose }: Props) {
  const locale = useLocale();
  return <Modal label={t("복구 스냅샷")} className="hd2-dialog hd2-recovery-dialog" onClose={onClose}>
    <header><HardDrive size={16} /><strong>{t("복구 스냅샷")}</strong><span>{t("저장하지 않은 작업의 복구본을 찾았습니다.")}</span></header>
    <div className="hd2-dialog-body hd2-recovery-list">
      {snapshots.map((snapshot) => <article key={snapshot.path}>
        <div>
          <strong>{snapshot.projectNumber} · {snapshot.projectName}</strong>
          <span>{snapshot.filePath ?? t("아직 파일로 저장하지 않음")}</span>
          <small>{t("저장 시각")}: {new Date(snapshot.savedAt).toLocaleString(locale === "en" ? "en-US" : "ko-KR")}</small>
        </div>
        <button type="button" className="is-primary" disabled={busy} onClick={() => onRestore(snapshot)}><RotateCcw size={13} />{t("복구")}</button>
        <button type="button" aria-label={t("복구 스냅샷 삭제")} title={t("복구 스냅샷 삭제")} disabled={busy} onClick={() => onDelete(snapshot)}><Trash2 size={13} /></button>
      </article>)}
    </div>
    <footer><span /><button type="button" onClick={onClose}>{t("닫기")}</button></footer>
  </Modal>;
}
