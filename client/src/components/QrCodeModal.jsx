import { useState } from "preact/hooks";
import cx from "classnames";
import { QRCodeSVG } from "qrcode.react";
import { IconCheck, IconCopy, IconPrinter, IconX } from "./Icons.jsx";
import ui from "../styles/ui.module.css";
import styles from "./QrCodeModal.module.css";

export default function QrCodeModal({ teams, onClose }) {
    const [copiedCode, setCopiedCode] = useState("");
    const list = Array.isArray(teams) ? teams : [teams];
    const isSheet = list.length > 1;

    async function handleCopy(code, url) {
        await navigator.clipboard?.writeText(url);
        setCopiedCode(code);
        setTimeout(() => setCopiedCode(""), 2000);
    }

    return (
        <div class={ui.modalBackdrop} onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div class={cx(ui.modalCard, { [styles.modalWide]: isSheet })} data-print-area>
                <div class={styles.header} data-no-print>
                    <h2 class={styles.headerTitle}>
                        {isSheet ? `All Team QR Codes (${list.length})` : `${list[0].name} — QR Code`}
                    </h2>
                    <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnIcon)} onClick={onClose} aria-label="Close">
                        <IconX />
                    </button>
                </div>

                <div class={styles.grid}>
                    {list.map((team) => {
                        const joinUrl = `${window.location.origin}/?join=${encodeURIComponent(team.joinCode)}`;
                        const isCopied = copiedCode === team.joinCode;
                        return (
                            <div key={team.id} class={styles.qrCard}>
                                <img src="/trefle.svg" alt="" style="width:28px; height:28px;" />
                                <h3 class={styles.teamTitle}>{team.name}</h3>
                                <p class={styles.meta}>Start #{team.startStep} • {team.direction}</p>
                                <div class={styles.qrWrap}>
                                    <QRCodeSVG value={joinUrl} size={isSheet ? 165 : 210} level="M" />
                                </div>
                                <div class={styles.code}>{team.joinCode}</div>
                                <p class={styles.url}>{joinUrl}</p>
                                {!isSheet && (
                                    <div class={styles.copyWrap} data-no-print>
                                        <button
                                            type="button"
                                            class={cx(ui.btn, ui.btnSecondary, ui.btnSm)}
                                            onClick={() => handleCopy(team.joinCode, joinUrl)}
                                        >
                                            {isCopied ? <IconCheck /> : <IconCopy />}
                                            <span>{isCopied ? "Link Copied" : "Copy Join Link"}</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                <div class={styles.actions} data-no-print>
                    <button type="button" class={cx(ui.btn, ui.btnGhost, ui.btnSm)} onClick={onClose}>
                        Close
                    </button>
                    <button type="button" class={cx(ui.btn, ui.btnPrimary, ui.btnSm)} onClick={() => window.print()}>
                        <IconPrinter />
                        <span>{isSheet ? "Print A4 Sheet" : "Print QR Code"}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}