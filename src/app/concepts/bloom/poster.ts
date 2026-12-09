/** Frames a snapshot of the tree with its story and saves it as a picture. */
export function savePoster(snapshot: string, words: { code: string; name: string; summary: string; period: string }, serif: string) {
  const image = new Image();
  image.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const pen = canvas.getContext("2d");
    if (!pen) return;
    const { width, height } = canvas;
    pen.drawImage(image, 0, 0);
    for (const [from, to] of [[0, 420], [height, height - 250]]) {
      const fade = pen.createLinearGradient(0, from, 0, to);
      fade.addColorStop(0, "rgba(16, 9, 44, .88)");
      fade.addColorStop(1, "rgba(16, 9, 44, 0)");
      pen.fillStyle = fade;
      pen.fillRect(0, Math.min(from, to), width, Math.abs(to - from));
    }
    const sans = getComputedStyle(document.body).fontFamily;
    pen.textAlign = "center";
    pen.fillStyle = "#fff3e2";

    // The fund name, on two lines if it needs them.
    pen.font = `400 56px ${serif}`;
    const lines = [""];
    for (const word of words.name.split(" ")) {
      const longer = `${lines[lines.length - 1]} ${word}`.trim();
      if (pen.measureText(longer).width > width - 140 && lines[lines.length - 1]) lines.push(word);
      else lines[lines.length - 1] = longer;
    }
    lines.slice(0, 2).forEach((line, i) => pen.fillText(line, width / 2, 110 + i * 64));
    pen.font = `500 88px ${serif}`;
    pen.fillStyle = "#ffb627";
    pen.fillText(words.summary, width / 2, 130 + Math.min(2, lines.length) * 64 + 40);

    pen.fillStyle = "#fff3e2";
    pen.font = `600 40px ${serif}`;
    pen.fillText("fundscope", width / 2, height - 118);
    pen.font = `500 25px ${sans}`;
    pen.fillText(`Every cluster of leaves is one trading day, ${words.period}.`, width / 2, height - 76);
    pen.globalAlpha = 0.75;
    pen.fillText("Past performance does not indicate future returns.", width / 2, height - 40);

    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `fundscope-tree-${words.code}.png`;
    link.click();
  };
  image.src = snapshot;
}
