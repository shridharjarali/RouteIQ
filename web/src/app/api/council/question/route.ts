import { type NextRequest, NextResponse } from "next/server";
import {
  answerCouncilQuestion,
  type CouncilDecision,
} from "~/server/council";

export const dynamic = "force-dynamic";

interface CouncilAgentNote {
  member: string;
  role?: string;
  note: string;
}

interface CouncilQuestionBody {
  question?: string;
  route?: Record<string, unknown> | null;
  decisions?: CouncilDecision[];
  agentNotes?: CouncilAgentNote[];
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as CouncilQuestionBody;
    const question = (body.question ?? "").trim();

    if (!question) {
      return NextResponse.json({ error: "question is required" }, { status: 400 });
    }

    const result = await answerCouncilQuestion({
      question,
      route: body.route ?? null,
      decisions: body.decisions ?? [],
      agentNotes: body.agentNotes ?? [],
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to answer council question: ${String(err)}` },
      { status: 500 },
    );
  }
}
