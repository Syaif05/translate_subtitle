import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const DEFAULT_GLOSSARY = `
Blender 3D = Blender 3D
Blender = Blender
viewport = viewport
render = render
keyframe = keyframe
timeline = timeline
modifier = modifier
mesh = mesh
object mode = Object Mode
edit mode = Edit Mode
UV = UV
shader = shader
node = node
material = material
texture = texture
plugin = plugin
add-on = add-on
Python = Python
JavaScript = JavaScript
React = React
Tailwind CSS = Tailwind CSS
API = API
`;

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    translations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "number" },
          text: { type: "string" },
        },
        required: ["id", "text"],
      },
    },
    description: {
      type: "string",
      description: "Penjelasan singkat isi subtitle dalam Bahasa Indonesia.",
    },
  },
  required: ["translations", "description"],
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: "OPENAI_API_KEY belum diatur di environment variable.",
      });
    }

    const {
      items,
      targetLanguage = "Bahasa Indonesia",
      glossary = "",
      wantDescription = false,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Items subtitle kosong." });
    }

    const totalChars = items.reduce((sum, item) => {
      return sum + String(item.text || "").length;
    }, 0);

    if (items.length > 120 || totalChars > 14000) {
      return res.status(400).json({
        error:
          "Chunk terlalu besar. Kurangi jumlah subtitle per request agar hemat token dan aman.",
      });
    }

    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

    const response = await client.responses.create({
      model,
      temperature: 0.2,
      max_output_tokens: 12000,
      instructions: `
Anda adalah penerjemah subtitle profesional.

Tugas:
- Terjemahkan teks subtitle ke ${targetLanguage}.
- Jangan menerjemahkan nama software, brand, istilah UI, command, path file, shortcut keyboard, nama fitur, nama bahasa pemrograman, nama library, dan istilah teknis yang lebih natural jika dibiarkan dalam bahasa Inggris.
- Contoh penting: "Blender 3D" harus tetap "Blender 3D", jangan menjadi "pencampur 3D".
- Pertahankan makna video pembelajaran/tutorial secara natural dan profesional.
- Jangan menambah penjelasan di teks subtitle.
- Pertahankan line break jika memungkinkan.
- Jangan mengubah ID.
- Output wajib JSON sesuai schema.
      `.trim(),
      input: [
        {
          role: "user",
          content: JSON.stringify({
            targetLanguage,
            glossary: `${DEFAULT_GLOSSARY}\n${glossary}`.trim(),
            wantDescription,
            items,
          }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "subtitle_translation_result",
          schema,
          strict: true,
        },
      },
    });

    const parsed = JSON.parse(response.output_text);

    return res.status(200).json(parsed);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Gagal menerjemahkan subtitle.",
      detail: error?.message || "Unknown error",
    });
  }
}