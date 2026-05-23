import { useMemo, useState } from "react";

const MAX_CHARS_PER_CHUNK = 12000;
const MAX_ITEMS_PER_CHUNK = 80;

const defaultGlossary = `Blender 3D = Blender 3D
viewport = viewport
render = render
keyframe = keyframe
timeline = timeline
modifier = modifier
mesh = mesh
shader = shader
node = node
material = material
texture = texture`;

function parseSubtitle(content) {
  const normalized = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);

  return blocks.map((block, index) => {
    const lines = block.split("\n");
    const timeIndex = lines.findIndex((line) => line.includes("-->"));

    if (timeIndex === -1) {
      return {
        type: "raw",
        id: index,
        raw: block,
      };
    }

    const prefixLines = lines.slice(0, timeIndex + 1);
    const textLines = lines.slice(timeIndex + 1);
    const text = textLines.join("\n").trim();

    if (!text) {
      return {
        type: "raw",
        id: index,
        raw: block,
      };
    }

    return {
      type: "cue",
      id: index,
      prefix: prefixLines.join("\n"),
      text,
    };
  });
}

function makeChunks(items) {
  const chunks = [];
  let current = [];
  let currentChars = 0;

  for (const item of items) {
    const length = item.text.length;

    if (
      current.length > 0 &&
      (current.length >= MAX_ITEMS_PER_CHUNK ||
        currentChars + length > MAX_CHARS_PER_CHUNK)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }

    current.push(item);
    currentChars += length;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

function rebuildSubtitle(blocks, translationsMap) {
  return blocks
    .map((block) => {
      if (block.type !== "cue") return block.raw;

      const translatedText = translationsMap.get(block.id) || block.text;
      return `${block.prefix}\n${translatedText}`;
    })
    .join("\n\n");
}

function getOutputFileName(fileName) {
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex === -1) return `${fileName}.id.srt`;

  const name = fileName.slice(0, dotIndex);
  const ext = fileName.slice(dotIndex);
  return `${name}.id${ext}`;
}

export default function App() {
  const [file, setFile] = useState(null);
  const [targetLanguage, setTargetLanguage] = useState("Bahasa Indonesia");
  const [glossary, setGlossary] = useState(defaultGlossary);
  const [translated, setTranslated] = useState("");
  const [description, setDescription] = useState("");
  const [progress, setProgress] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const canDownload = useMemo(() => translated.trim().length > 0, [translated]);

  async function handleTranslate() {
    try {
      setError("");
      setTranslated("");
      setDescription("");

      if (!file) {
        setError("Pilih file subtitle terlebih dahulu.");
        return;
      }

      setIsLoading(true);
      setProgress("Membaca file subtitle...");

      const content = await file.text();
      const blocks = parseSubtitle(content);
      const cues = blocks
        .filter((block) => block.type === "cue")
        .map((block) => ({
          id: block.id,
          text: block.text,
        }));

      if (cues.length === 0) {
        setError("Tidak ditemukan subtitle cue dengan format waktu '-->'.");
        return;
      }

      const chunks = makeChunks(cues);
      const translationsMap = new Map();
      let finalDescription = "";

      for (let i = 0; i < chunks.length; i++) {
        setProgress(`Menerjemahkan bagian ${i + 1} dari ${chunks.length}...`);

        const response = await fetch("/api/translate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            items: chunks[i],
            targetLanguage,
            glossary,
            wantDescription: i === 0,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data?.detail || data?.error || "Request gagal.");
        }

        for (const item of data.translations || []) {
          translationsMap.set(item.id, item.text);
        }

        if (i === 0) {
          finalDescription = data.description || "";
        }
      }

      const output = rebuildSubtitle(blocks, translationsMap);

      setTranslated(output);
      setDescription(finalDescription);
      setProgress("Selesai. File subtitle berhasil diterjemahkan.");
    } catch (err) {
      setError(err.message || "Terjadi kesalahan.");
      setProgress("");
    } finally {
      setIsLoading(false);
    }
  }

  function handleDownload() {
    if (!translated || !file) return;

    const blob = new Blob([translated], {
      type: "text/plain;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = getOutputFileName(file.name);
    a.click();

    URL.revokeObjectURL(url);
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-blue-100 text-slate-900">
      <section className="mx-auto flex min-h-screen w-full max-w-5xl flex-col px-4 py-8">
        <div className="mb-8 text-center">
          <div className="mb-3 inline-flex rounded-full border border-blue-200 bg-white px-4 py-1 text-sm font-medium text-blue-700 shadow-sm">
            Translate Subtitle Cepat & Hemat Token
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-slate-950 md:text-5xl">
            Subtitle Translator
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-600 md:text-base">
            Upload file .srt, .vtt, atau subtitle sejenis. Timestamp akan
            dipertahankan, sedangkan teks subtitle diterjemahkan secara
            profesional dengan menjaga istilah teknis seperti Blender 3D,
            viewport, render, keyframe, dan istilah tutorial lainnya.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-[1fr_0.9fr]">
          <div className="rounded-3xl border border-blue-100 bg-white p-5 shadow-xl shadow-blue-100/60">
            <label className="block text-sm font-semibold text-slate-800">
              File subtitle
            </label>

            <div className="mt-2 rounded-2xl border border-dashed border-blue-300 bg-blue-50/60 p-5">
              <input
                type="file"
                accept=".srt,.vtt,.sbv,.txt"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full cursor-pointer rounded-xl bg-white p-3 text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-blue-700"
              />

              {file && (
                <p className="mt-3 text-sm text-slate-600">
                  File dipilih:{" "}
                  <span className="font-semibold text-slate-900">
                    {file.name}
                  </span>
                </p>
              )}
            </div>

            <label className="mt-5 block text-sm font-semibold text-slate-800">
              Target bahasa
            </label>
            <input
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="mt-2 w-full rounded-2xl border border-blue-100 bg-white px-4 py-3 text-sm outline-none ring-blue-200 focus:ring-4"
              placeholder="Contoh: Bahasa Indonesia"
            />

            <label className="mt-5 block text-sm font-semibold text-slate-800">
              Glossary / istilah yang jangan salah diterjemahkan
            </label>
            <textarea
              value={glossary}
              onChange={(e) => setGlossary(e.target.value)}
              rows={8}
              className="mt-2 w-full resize-none rounded-2xl border border-blue-100 bg-white px-4 py-3 font-mono text-sm outline-none ring-blue-200 focus:ring-4"
              placeholder="Blender 3D = Blender 3D"
            />

            <button
              onClick={handleTranslate}
              disabled={isLoading}
              className="mt-5 w-full rounded-2xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-blue-200 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
            >
              {isLoading ? "Sedang menerjemahkan..." : "Translate Subtitle"}
            </button>

            {progress && (
              <p className="mt-4 rounded-2xl bg-blue-50 px-4 py-3 text-sm text-blue-700">
                {progress}
              </p>
            )}

            {error && (
              <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </p>
            )}
          </div>

          <div className="rounded-3xl border border-blue-100 bg-white p-5 shadow-xl shadow-blue-100/60">
            <h2 className="text-lg font-bold text-slate-950">Hasil</h2>

            <div className="mt-4 rounded-2xl bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-800">
                Penjelasan singkat isi subtitle
              </p>
              <p className="mt-2 min-h-16 text-sm leading-6 text-slate-600">
                {description ||
                  "Belum ada. Setelah translate, ringkasan isi subtitle akan muncul di sini."}
              </p>
            </div>

            <label className="mt-5 block text-sm font-semibold text-slate-800">
              Preview subtitle hasil translate
            </label>
            <textarea
              value={translated}
              readOnly
              rows={15}
              className="mt-2 w-full resize-none rounded-2xl border border-blue-100 bg-slate-950 px-4 py-3 font-mono text-xs leading-5 text-blue-50 outline-none"
              placeholder="Hasil subtitle akan muncul di sini..."
            />

            <button
              onClick={handleDownload}
              disabled={!canDownload}
              className="mt-5 w-full rounded-2xl border border-blue-200 bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-sm transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:text-slate-300"
            >
              Download File Subtitle
            </button>

            <p className="mt-4 text-xs leading-5 text-slate-500">
              Tips hemat biaya: aplikasi ini hanya mengirim teks subtitle ke
              OpenAI, bukan timestamp. File juga diproses per bagian agar lebih
              stabil dan tidak boros token.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}