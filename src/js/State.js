import { PDFDocument, rgb, degrees, degreesToRadians } from "pdf-lib";
import QRCode from "qrcode-svg";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
GlobalWorkerOptions.workerSrc = new URL('../../node_modules/pdfjs-dist/build/pdf.worker.mjs', import.meta.url).toString();

export { State };

const dataElements = {
    bgInput: document.getElementById('bgInput'),
    links: document.getElementById('links'),
    fileName: document.getElementById("fileName"),
    fgColor: document.getElementById('fgColor'),
    bgColor: document.getElementById('bgColor'),
    fgColorhex: document.getElementById('fgColor'),
    bgColorhex: document.getElementById('bgColor'),
    ecLevel: document.getElementById('ecLevel'),
    posX: document.getElementById('posX'),
    posY: document.getElementById('posY'),
    qrSize: document.getElementById('qrSize'),
    qrRot: document.getElementById('qrRot'),
    fgAlpha: document.getElementById("fgColorAlpha"),
    bgAlpha: document.getElementById("bgColorAlpha"),
}

const visualElements = {
    progress: document.getElementById("progressDone"),
    canvas_container: document.getElementById("canvasContainer"),
    canvas_bg: document.getElementById("canvas_bg"),
    ctx_bg: document.getElementById("canvas_bg").getContext("2d"),
    canvas_fg: document.getElementById("canvas_fg"),
    ctx_fg: document.getElementById("canvas_fg").getContext("2d"),
}

const valueOrPlaceholder = el => { return el.value || el.placeholder };


class State {
    get links() {
        return dataElements.links.value.split('\n')
            .map(link => link.trim()).filter(link => link !== '')
    }
    get fileName() { return valueOrPlaceholder(dataElements.fileName) };

    // background
    bgPdf = null;
    bgPage = null;
    pdfjsPage = null;
    bgWidth = 0;
    bgHeight = 0;
    pdf2canvas = 0;

    // qrcode options
    // getters
    get ecLevel() { return dataElements.ecLevel.value || "M" }
    get fgHex() { return dataElements.fgColor.value }
    get fgRgb() { return hex2rgb(this.fgHex) }
    get bgHex() { return dataElements.bgColor.value }
    get bgRgb() { return hex2rgb(this.bgHex) }
    get fgAlpha() { return dataElements.fgAlpha.checked ? 1 : 0 }
    get bgAlpha() { return dataElements.bgAlpha.checked ? 1 : 0 }
    get x() { return parseFloat(valueOrPlaceholder(dataElements.posX)) }
    get y() { return parseFloat(valueOrPlaceholder(dataElements.posY)) }
    get size() { return parseFloat(valueOrPlaceholder(dataElements.qrSize)) }
    get rot() { return parseFloat(valueOrPlaceholder(dataElements.qrRot)) }
    get deg() { return degrees(this.rot) }

    // setters
    set x(v) { dataElements.posX.value = v }
    set y(v) { dataElements.posY.value = v }
    set size(v) { dataElements.qrSize.value = v }
    set rot(v) { dataElements.qrRot.value = v }

    // flow control
    stop = false;
    interrupt() { this.stop = true }
    xo = null;
    yo = null;

    // functions
    constructor() {
        this.interactiveDraw = this.interactiveDraw.bind(this);
        this.toggleDraw = this.toggleDraw.bind(this);
        this.draw = this.draw.bind(this);
        this.interrupt = this.interrupt.bind(this);
        this.makePdf = this.makePdf.bind(this);
    }


    async setBg(event) {
        if (dataElements.bgInput.files.length == 0) return false;
        const arrayBuffer = await dataElements.bgInput.files[0].arrayBuffer();

        try {
            this.bgPdf = await PDFDocument.load(arrayBuffer);
            this.bgPage = this.bgPdf.getPage(0);
            dataElements.bgInput.classList.remove("is-invalid");
        } catch {
            dataElements.bgInput.classList.add("is-invalid");
            return false
        }
        this.bgWidth = this.bgPage.getWidth();
        this.bgHeight = this.bgPage.getHeight();

        let pdf = await getDocument({ data: arrayBuffer }).promise;
        this.pdfjsPage = await pdf.getPage(1);


        // Container size: scale to fit while keeping aspect ratio
        const containerWidth = visualElements.canvas_bg.parentElement.clientWidth;
        const containerHeight = visualElements.canvas_bg.parentElement.parentElement.clientWidth;
        this.pdf2canvas = Math.min(containerWidth / this.bgWidth, containerHeight / this.bgHeight);
        const scaledViewport = this.pdfjsPage.getViewport({ scale: this.pdf2canvas });

        visualElements.canvas_bg.width = canvas_fg.width = scaledViewport.width;
        visualElements.canvas_bg.height = canvas_fg.height = scaledViewport.height;
        visualElements.canvas_container.removeAttribute("hidden");

        await this.pdfjsPage.render(
            { canvasContext: visualElements.ctx_bg, viewport: scaledViewport }
        ).promise;

        return true;
    }

    async makePdf() {
        if (!this.bgPdf) return;

        // using embedded pages is more efficient (and fast!)
        const output = await PDFDocument.create();
        const [bgTemplate] = await output.copyPages(this.bgPdf, [0]);
        const bgEmbedded = await output.embedPage(bgTemplate);

        // transform center-based coords to top-left corner coords
        const alpha = degreesToRadians(this.rot);
        const sin_a = Math.sin(alpha);
        const cos_a = Math.cos(alpha);
        const tx = this.x + this.bgWidth / 2 - this.size / 2 * (cos_a + sin_a);
        const ty = this.y + this.bgHeight / 2 + this.size / 2 * (cos_a - sin_a);

        // Process BATCH_SIZE links at a time in separate processes
        // This way, the UI can still be responsive while working
        const BATCH_SIZE = 8;
        const links = this.links;
        for (let i = 0; i < links.length; i += BATCH_SIZE) {
            if (this.stop) {
                this.stop = false;
                return null;
            }

            let batch = links.slice(i, i + BATCH_SIZE);
            await Promise.all(batch.map(async (link) => {
                const page = output.addPage([this.bgWidth, this.bgHeight]);
                page.drawPage(bgEmbedded);

                const path = makeQR(link, this.ecLevel);
                // background (rectangle)
                page.drawSvgPath("M0,0 H1 V1 H0 Z", {
                    x: tx, y: ty, color: this.bgRgb, opacity: this.bgAlpha, rotate: this.deg, scale: this.size
                });
                // foreground
                page.drawSvgPath(path, {
                    x: tx, y: ty, color: this.fgRgb, opacity: this.fgAlpha, rotate: this.deg, scale: this.size
                });
            }));

            // update UI
            const processed = Math.min(i + BATCH_SIZE, links.length);
            const percent = Math.round((processed / links.length) * 100);
            visualElements.progress.style.width = percent + "%";
            visualElements.progress.setAttribute("aria-valuenow", percent);
            visualElements.progress.textContent = percent + "%";
            await new Promise(r => setTimeout(r, 0));
        }

        visualElements.progress.setAttribute("aria-valuenow", "Preparo il download");
        visualElements.progress.textContent = "Preparo il download...";

        return await output.save();
    }

    toggleDraw(event) {
        if (this.xo != null) {
            this.xo = this.yo = null;
        } else {
            this.xo = event.offsetX;
            this.yo = event.offsetY;
        }
    }

    interactiveDraw(event) {
        if (this.xo == null) return;

        let dx = event.offsetX - this.xo;
        let dy = event.offsetY - this.yo;
        let size = Math.sqrt(2 * (dx ** 2 + dy ** 2));

        let rot = -45 + Math.atan2(dy, dx) / Math.PI * 180;
        if (!event.altKey) {
            rot = Math.round(rot / 15) * 15;
        }

        // transform to pdf-based coordinates and save
        this.x = ((this.xo - visualElements.canvas_fg.width / 2) / this.pdf2canvas).toFixed(3);
        this.y = -((this.yo - visualElements.canvas_fg.height / 2) / this.pdf2canvas).toFixed(3);
        this.size = (size / this.pdf2canvas).toFixed(3);
        this.rot = rot.toFixed(3);

        this.draw();
    }

    draw() {
        let size = this.size * this.pdf2canvas;
        let xo = this.x * this.pdf2canvas + visualElements.canvas_fg.width / 2;
        let yo = -this.y * this.pdf2canvas + visualElements.canvas_fg.height / 2;

        let tx = new DOMMatrix()
            .translate(xo, yo)
            .rotate(0, 0, this.rot)
            .translate(-size / 2, -size / 2)
            .scale(size, size);

        let link = this.links[0] || "Anteprima";
        const ctx = visualElements.ctx_fg;
        ctx.clearRect(0, 0, visualElements.canvas_fg.width, visualElements.canvas_fg.height);
        ctx.save();
        ctx.setTransform(tx);
        ctx.fillStyle = this.bgHex + (this.bgAlpha === 1 ? "ff" : "00");
        ctx.fill(new Path2D("M0,0 H1 V1 H0 Z"));
        ctx.fillStyle = this.fgHex + (this.fgAlpha === 1 ? "ff" : "00");
        ctx.fill(new Path2D(makeQR(link, this.ecLevel)));
        ctx.restore();
    }
}

function makeQR(content, ecLevel) {
    try {
        const svg = new QRCode({ content, padding: 4, width: 1, height: 1, ecl: ecLevel, join: true }).svg();
        const start = svg.indexOf('d="') + 3;
        const end = svg.indexOf('" /></svg>');
        return svg.substring(start, end);
    } catch {
        throw "Unable to process content: " + content;
    }
}

function hex2rgb(hex) {
    const bigint = parseInt(hex.substring(1), 16);
    let r = ((bigint >> 16) & 255) / 255;
    let g = ((bigint >> 8) & 255) / 255;
    let b = (bigint & 255) / 255;
    return rgb(r, g, b);
}