import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, MessageCircle, Send, X } from "lucide-react";

import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../services/Api";
import {
  getMyChatMessages,
  sendCustomerMessage,
  type ChatMessage,
} from "../services/chatApi";

function formatTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default function ChatUs() {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const refreshMessages = useCallback(async () => {
    try {
      const nextMessages = await getMyChatMessages();
      setMessages(nextMessages);
      setError("");
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Unable to load your messages."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || user?.role !== "customer") return;

    setMessages([]);
    setLoading(true);
    void refreshMessages();

    const intervalId = window.setInterval(() => {
      void refreshMessages();
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, [isOpen, refreshMessages, user?._id, user?.role]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();

    if (!content || sending) return;

    setSending(true);
    setError("");

    try {
      const sentMessage = await sendCustomerMessage(content);
      setMessages((current) => [...current, sentMessage]);
      setDraft("");
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Your message could not be sent."));
    } finally {
      setSending(false);
    }
  };

  if (user?.role !== "customer") return null;

  return (
    <div className="fixed bottom-16 right-4 z-50 sm:bottom-16 sm:right-6">
      {isOpen && (
        <section
          aria-label="Customer support chat"
          className="mb-3 flex h-[min(34rem,calc(100dvh-7rem))] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <header className="flex items-center justify-between bg-slate-950 px-4 py-3.5 text-white">
            <div>
              <h2 className="font-semibold">Chat with our team</h2>
              <p className="mt-0.5 text-xs text-slate-300">
                We usually reply as soon as possible
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Close chat"
            >
              <X size={18} />
            </button>
          </header>

          <div
            className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4"
            aria-live="polite"
          >
            {loading && messages.length === 0 && (
              <div className="flex justify-center py-8 text-slate-400">
                <LoaderCircle size={22} className="animate-spin" />
              </div>
            )}
            {!loading && messages.length === 0 && (
              <p className="rounded-xl bg-white p-3 text-center text-sm text-slate-500 shadow-sm">
                Send us a message and our team will get back to you.
              </p>
            )}
            {messages.map((message) => {
              const isMine = message.sender._id === user._id;

              return (
                <div
                  key={message._id}
                  className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                      isMine
                        ? "rounded-br-md bg-slate-900 text-white"
                        : "rounded-bl-md border border-slate-200 bg-white text-slate-800"
                    }`}
                  >
                    {message.audience === "broadcast" && (
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-orange-600">
                        Announcement
                      </p>
                    )}
                    <p className="whitespace-pre-wrap break-words">{message.content}</p>
                    <p
                      className={`mt-1 text-right text-[10px] ${
                        isMine ? "text-slate-300" : "text-slate-400"
                      }`}
                    >
                      {formatTime(message.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {error && (
            <p role="alert" className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-2 border-t border-slate-200 p-3">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={2000}
              rows={1}
              placeholder="Write a message..."
              aria-label="Write a message"
              className="max-h-24 min-h-10 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}
            </button>
          </form>
        </section>
      )}

      <span className="mb-1 block text-center text-xs font-semibold text-slate-700 drop-shadow-sm">
        Chat support
      </span>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-label={isOpen ? "Close support chat" : "Open support chat"}
        title="Chat with support"
        className="ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-950 text-white shadow-lg transition hover:scale-105 hover:bg-slate-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-slate-300"
      >
        {isOpen ? <X size={23} /> : <MessageCircle size={24} />}
      </button>
    </div>
  );
}
