import * as bootstrap from 'bootstrap';
import { State } from './State';
import { setTheme, toggleTheme } from './theme';
import { textarea, render, syncScroll } from './textEditor';

let options = new State();

window.addEventListener('load', async () => {
    setTheme();
    await options.setBg();
    console.log("before");
    options.draw();
    console.log("after");

    // Init tooltips
    const tooltipTriggerList = document.querySelectorAll('[data-bs-toggle="tooltip"]');
    [...tooltipTriggerList].map(tooltipTriggerEl => new bootstrap.Tooltip(tooltipTriggerEl));
});

document.getElementById("themeToggle").addEventListener("click", toggleTheme);

textarea.addEventListener('input', render);
textarea.addEventListener('scroll', syncScroll);
window.addEventListener('load', () => { render(); syncScroll(); });

document.getElementById('bgInput').addEventListener("change", options.draw);
document.getElementById('qrSize').addEventListener("change", options.draw);
document.getElementById('posX').addEventListener("change", options.draw);
document.getElementById('posY').addEventListener("change", options.draw);
document.getElementById('qrRot').addEventListener("change", options.draw);
document.getElementById('fgColorAlpha').addEventListener("change", options.draw);
document.getElementById('fgColor').addEventListener("change", options.draw);
document.getElementById('bgColorAlpha').addEventListener("change", options.draw);
document.getElementById('bgColor').addEventListener("change", options.draw);
document.getElementById('ecLevel').addEventListener("change", options.draw);
document.getElementById('bgInput').addEventListener('change', async () => { updatePDF(); makePreview(); });
document.getElementById('bgInput').addEventListener('change', async () => { options.setBg() });



function downloadPDF(pdfBytes, name) {
    const blob = new Blob([pdfBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

document.getElementById('generateBtn').addEventListener('click', async () => {
    document.getElementById("downloadGroup").setAttribute("hidden", "");
    document.getElementById("progressGroup").classList.remove("d-none");
    document.getElementById("progressGroup").classList.add("d-flex");
    document.getElementById("progressDone").style.width = "0%";
    document.getElementById("progressDone").setAttribute("aria-valuenow", 0);

    const pdfBytes = await options.makePdf();
    document.getElementById("progressDone").style.width = "100%";
    document.getElementById("progressDone").setAttribute("aria-valuenow", 100);

    if (pdfBytes != null) {
        downloadPDF(pdfBytes, options.fileName);
    }

    document.getElementById("progressGroup").classList.remove("d-flex");
    document.getElementById("progressGroup").classList.add("d-none");
    document.getElementById("downloadGroup").removeAttribute("hidden");
});

document.getElementById("stopBtn").addEventListener("click", options.interrupt);


// enable interactive editing on non-touch devices
let isTouch = (('ontouchstart' in window) ||
    (navigator.maxTouchPoints > 0) ||
    (navigator.msMaxTouchPoints > 0));
if (!isTouch) {
    document.getElementById("canvas_fg").addEventListener("click", options.toggleDraw);
    document.getElementById("canvas_fg").addEventListener("mousemove", options.interactiveDraw);
} else {
    document.getElementById("canvas_fg").removeAttribute("data-bs-toggle");
}
