import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function sanitizeStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Server-side AI report analysis using @google/genai Interactions API (gemini-helium)
  app.post('/api/ai/analyze-report', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: 'Ключ Gemini API не настроен в окружении сервера (Settings > Secrets). Точные правила диагностики продолжают работать.',
        });
      }

      const { laptop, rawSnippet, whitelistApps } = req.body ?? {};
      if (!laptop || typeof laptop !== 'object') {
        return res.status(400).json({ error: 'Не переданы данные диагностики ноутбука.' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const systemInstruction = [
        'Ты — опытный системный администратор и заботливый тех-помощник детской школы программирования KIBERone.',
        'Отвечай строго на русском языке.',
        'Нужно подготовить две сводки по ноутбуку:',
        '1) summaryShort — 1-2 предельно понятных предложения для человека БЕЗ технических знаний (можно ли вести урок, нужна ли розетка, что мешает).',
        '2) summaryMaster — профессиональная техническая сводка для мастера по ремонту (железо, SMART, износ АКБ, ошибки, автозагрузка, риски).',
        'ВАЖНО: Программы из списка рабочих инструментов (например FlClashX, Koala-Clash) НЕ являются угрозой — это рабочий VPN для учебных ИИ-сервисов.',
        'Укажи практичные шаги для координатора, для мастера, совет по апгрейду (ОЗУ/SSD/батарея — реально ли улучшить) и заметки по безопасности/играм.',
      ].join('\n');

      const prompt = JSON.stringify({
        metrics: {
          code: laptop.code,
          hostname: laptop.hostname,
          model: laptop.model,
          os: laptop.os,
          cpu: laptop.cpu,
          gpu: laptop.gpu,
          ramGb: laptop.ramGb,
          diskTotalGb: laptop.diskTotalGb,
          ssdFreeGb: laptop.ssdFreeGb,
          batteryWearPct: laptop.batteryWearPct,
          batteryCycles: laptop.batteryCycles,
          powerOnline: laptop.powerOnline,
          defenderStatus: laptop.defenderStatus,
          unsecuredAccount: laptop.unsecuredAccount,
          smartWarning: laptop.smartWarning,
          criticalErrorsCount: laptop.criticalErrorsCount,
          installedGames: Array.isArray(laptop.installedGames) ? laptop.installedGames.slice(0, 20) : [],
          startupItems: Array.isArray(laptop.startupItems) ? laptop.startupItems.slice(0, 25) : [],
          flags: Array.isArray(laptop.flags) ? laptop.flags.slice(0, 15) : [],
          whitelistApps: Array.isArray(whitelistApps) ? whitelistApps.slice(0, 15) : ['FlClashX', 'Koala-Clash'],
        },
        rawExcerpt: sanitizeStr(rawSnippet, 5000),
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summaryShort: { type: 'string' },
              summaryMaster: { type: 'string' },
              actionsForCoord: { type: 'array', items: { type: 'string' } },
              actionsForMaster: { type: 'array', items: { type: 'string' } },
              upgradeAdvice: { type: 'string' },
              riskNotes: { type: 'array', items: { type: 'string' } },
            },
            required: ['summaryShort', 'summaryMaster', 'actionsForCoord', 'actionsForMaster', 'upgradeAdvice'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'ИИ вернул пустой ответ. Попробуйте повторить анализ чуть позже.' });
      }
      const parsed = JSON.parse(rawText);
      res.json({ analysis: parsed });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error('AI analysis error:', msg);
      res.status(500).json({ error: `Ошибка ИИ-анализа: ${msg.slice(0, 260)}` });
    }
  });

  // Frontend middleware / static serving
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KIBERone diagnostics server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
