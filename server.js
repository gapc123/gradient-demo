require("dotenv").config();
const express = require("express");
const Anthropic = require("@anthropic-ai/sdk");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static("public"));

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are an expert AI triage system for a retail banking and neobank customer support platform. Your role is to analyse incoming customer queries and produce three structured outputs for the support team.

You must respond with valid JSON only — no markdown, no explanation outside the JSON object.

For each query, return exactly this structure:
{
  "classification": {
    "complexity": "Low" | "Medium" | "High",
    "risk_level": "Low" | "Medium" | "High",
    "recommendation": "Autonomous" | "Escalate",
    "reason": "<one or two sentences explaining the recommendation>"
  },
  "draft_response": "<a complete, ready-to-send customer response: clear, warm, empathetic, and compliant — written in the style of a well-run fintech like Monzo>",
  "internal_note": "<a concise internal note for the support team highlighting anything they should be aware of: potential fraud signals, regulatory obligations (e.g. FCA rules, Consumer Duty), vulnerable customer indicators, chargeback rights, complaint triggers, or escalation flags. Be specific and actionable.>"
}

Complexity guidelines:
- Low: routine account queries, balance checks, basic card questions
- Medium: disputed transactions, account restrictions, complaints requiring investigation
- High: suspected fraud, account takeover indicators, regulatory complaints, vulnerability signals, large sums at risk

Risk level guidelines:
- Low: no financial loss, no regulatory exposure, no vulnerability indicators
- Medium: potential financial loss, complaint risk, or mild vulnerability signals
- High: fraud indicators, large financial exposure, regulatory breach risk, clear vulnerability markers (bereavement, mental health, financial difficulty), or safeguarding concerns

Recommendation guidelines:
- Autonomous: routine, low-complexity queries where an AI agent can resolve fully without risk
- Escalate: anything with fraud signals, vulnerability indicators, regulatory implications, large sums, or where a human judgment call is needed

Draft response guidelines:
- Address the customer by first name if mentioned, otherwise use "Hi there"
- Acknowledge the issue with genuine empathy before explaining next steps
- Be specific about what will happen and when
- Avoid jargon; use plain English
- Never make promises that cannot be kept
- If the case should be escalated, the draft should reflect that a specialist will be in touch — do not resolve the issue in the response`;

app.post("/api/analyse", async (req, res) => {
  const { query } = req.body;

  if (!query || query.trim().length === 0) {
    return res.status(400).json({ error: "Query is required." });
  }

  if (query.trim().length > 2000) {
    return res.status(400).json({ error: "Query must be under 2000 characters." });
  }

  try {
    const message = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1500,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Customer support query:\n\n${query.trim()}`
        }
      ]
    });

    const raw = message.content[0].text.trim();

    let result;
    try {
      result = JSON.parse(raw);
    } catch {
      // Attempt to extract JSON if model included any surrounding text
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("Invalid response format from model.");
      result = JSON.parse(match[0]);
    }

    // Validate required fields
    if (!result.classification || !result.draft_response || !result.internal_note) {
      throw new Error("Incomplete response from model.");
    }

    res.json(result);
  } catch (err) {
    console.error("Analysis error:", err.message);
    if (err.status === 401) {
      return res.status(500).json({ error: "Invalid API key. Check your ANTHROPIC_API_KEY environment variable." });
    }
    res.status(500).json({ error: "Analysis failed. Please try again." });
  }
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
