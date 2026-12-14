// SPDX-License-Identifier: Apache-2.0
import { App } from "antd";
import { useState } from "react";
import { fetchCoachAnswer } from "../../api/interview";
import { t } from "../../i18n";
import type { InterviewCoachAnswer } from "../../types";

/** 教练答案只在同一会话、同一轮展示，不写入面试消息。 */
export function useInterviewCoachAnswer(sessionId?: number, answeredRounds?: number) {
  const { message } = App.useApp();
  const [result, setResult] = useState<{ round: string; answer: InterviewCoachAnswer } | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const round = `${sessionId}:${answeredRounds}`;
  return {
    answer: result?.round === round ? result.answer : null,
    loading,
    async ask() {
      if (sessionId == null || loading) return;
      setLoading(true);
      try {
        setResult({ round, answer: await fetchCoachAnswer(sessionId) });
      } catch (error) {
        message.error(error instanceof Error ? error.message : t("interview.coach.failed"));
      } finally {
        setLoading(false);
      }
    },
    dismiss: () => setResult(null),
  };
}
