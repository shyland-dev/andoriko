/** Formatos que executam algo ao abrir, ou que costumam esconder um que executa. */
const RISKY_EXTENSIONS = new Set(
  (
    'apk app appimage bat chm cmd com cpl deb dll dmg docm exe gadget hta htm html img iso jar js jse ' +
    'lnk mht mhtml msc msi msix pif pkg pptm ps1 py reg rpm scf scr sh shtml svg url vb vbe vbs vhd ' +
    'vhdx ws wsf wsh xhtml xlam xll xlsm'
  ).split(' '),
);

/** Decide só pelo nome: o tipo declarado vem de quem enviou. */
export function isRiskyFile(fileName: string): boolean {
  // O Windows ignora pontos e espaços no fim do nome.
  const extension = /\.([^.]+)[. ]*$/.exec(fileName)?.[1]?.trim().toLowerCase();
  return extension !== undefined && RISKY_EXTENSIONS.has(extension);
}
