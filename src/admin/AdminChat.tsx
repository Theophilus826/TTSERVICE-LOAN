import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  LoaderCircle,
  Megaphone,
  MessageSquare,
  Search,
  Send,
  Users,
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../services/Api";
import {
  broadcastAdminMessage,
  getAdminConversationMessages,
  getAdminConversations,
  sendAdminMessage,
  type ChatCustomer,
  type ChatMessage,
} from "../services/chatApi";

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default function AdminChat() {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<ChatCustomer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [broadcastDraft, setBroadcastDraft] = useState("");
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [sending, setSending] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const selectedCustomer = useMemo(
    () => customers.find((customer) => customer._id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId],
  );
  const canBroadcast = user?.role === "admin" || user?.role === "super_admin";

  useEffect(() => {
    let active = true;

    const loadCustomers = async (showLoading: boolean) => {
      if (showLoading) setLoadingCustomers(true);

      try {
        const nextCustomers = await getAdminConversations(search);
        if (!active) return;

        setCustomers(nextCustomers);
        setSelectedCustomerId((current) => {
          if (current && nextCustomers.some((customer) => customer._id === current)) {
            return current;
          }

          return nextCustomers[0]?._id ?? "";
        });
        setError("");
      } catch (requestError) {
        if (active) {
          setError(getApiErrorMessage(requestError, "Unable to load customer conversations."));
        }
      } finally {
        if (active && showLoading) setLoadingCustomers(false);
      }
    };

    void loadCustomers(true);
    const intervalId = window.setInterval(() => {
      void loadCustomers(false);
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [search]);

  useEffect(() => {
    setMessages([]);
    if (!selectedCustomerId) {
      return;
    }

    let active = true;
    const loadMessages = async () => {
      try {
        const nextMessages = await getAdminConversationMessages(selectedCustomerId);
        if (active) {
          setMessages(nextMessages);
          setError("");
        }
      } catch (requestError) {
        if (active) {
          setError(getApiErrorMessage(requestError, "Unable to load this conversation."));
        }
      }
    };

    void loadMessages();
    const intervalId = window.setInterval(() => {
      void loadMessages();
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [selectedCustomerId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();

    if (!content || !selectedCustomerId || sending) return;

    setSending(true);
    setError("");

    try {
      const sentMessage = await sendAdminMessage(selectedCustomerId, content);
      setMessages((current) => [...current, sentMessage]);
      setCustomers((current) =>
        current.map((customer) =>
          customer._id === selectedCustomerId
            ? {
                ...customer,
                latestMessage: {
                  content: sentMessage.content,
                  createdAt: sentMessage.createdAt,
                  sender: sentMessage.sender._id,
                },
              }
            : customer,
        ),
      );
      setDraft("");
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Your reply could not be sent."));
    } finally {
      setSending(false);
    }
  };

  const handleBroadcast = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = broadcastDraft.trim();

    if (!content || !canBroadcast || broadcasting) return;

    setBroadcasting(true);
    setError("");
    setNotice("");

    try {
      await broadcastAdminMessage(content);
      setBroadcastDraft("");
      setBroadcastOpen(false);
      setNotice("Announcement sent to all customers.");
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "The announcement could not be sent."));
    } finally {
      setBroadcasting(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-bold text-slate-950">Customer messages</h2>
          <p className="mt-1 text-sm text-slate-500">
            Reply to customers and send announcements to everyone.
          </p>
        </div>
        {canBroadcast && (
          <button
            type="button"
            onClick={() => setBroadcastOpen((open) => !open)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Megaphone size={17} />
            {broadcastOpen ? "Close announcement" : "Message all customers"}
          </button>
        )}
      </header>

      {broadcastOpen && canBroadcast && (
        <form
          onSubmit={handleBroadcast}
          className="space-y-3 rounded-2xl border border-orange-200 bg-orange-50 p-4"
        >
          <div>
            <h3 className="font-semibold text-slate-900">Send a broadcast</h3>
            <p className="mt-1 text-sm text-slate-600">
              This message will appear in every customer&apos;s support chat.
            </p>
          </div>
          <textarea
            value={broadcastDraft}
            onChange={(event) => setBroadcastDraft(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Write an announcement..."
            aria-label="Announcement message"
            className="w-full rounded-xl border border-orange-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!broadcastDraft.trim() || broadcasting}
              className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {broadcasting ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Send size={16} />
              )}
              Send to everyone
            </button>
          </div>
        </form>
      )}

      {(error || notice) && (
        <p
          role={error ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            error
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {error || notice}
        </p>
      )}

      <section className="grid min-h-[min(42rem,calc(100dvh-13rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className="flex min-h-64 flex-col border-b border-slate-200 lg:border-b-0 lg:border-r">
          <div className="border-b border-slate-100 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">Customers</h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                {customers.length}
              </span>
            </div>
            <label className="relative block">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search customers"
                aria-label="Search customers"
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
              />
            </label>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {loadingCustomers && customers.length === 0 && (
              <div className="flex justify-center py-8 text-slate-400">
                <LoaderCircle size={22} className="animate-spin" />
              </div>
            )}
            {!loadingCustomers && customers.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                <Users size={22} className="mx-auto mb-2 text-slate-300" />
                No customers found.
              </div>
            )}
            {customers.map((customer) => (
              <button
                key={customer._id}
                type="button"
                onClick={() => setSelectedCustomerId(customer._id)}
                className={`mb-1 flex w-full items-start gap-3 rounded-xl p-3 text-left transition ${
                  selectedCustomerId === customer._id
                    ? "bg-slate-100"
                    : "hover:bg-slate-50"
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
                  {customer.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    {customer.name}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-slate-500">
                    {customer.latestMessage?.content ?? customer.email ?? "No messages yet"}
                  </span>
                  {customer.latestMessage && (
                    <span className="mt-1 block text-[10px] text-slate-400">
                      {formatDate(customer.latestMessage.createdAt)}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <div className="flex min-h-[28rem] flex-col">
          {selectedCustomer ? (
            <>
              <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700">
                  {selectedCustomer.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-slate-900">
                    {selectedCustomer.name}
                  </h3>
                  <p className="truncate text-xs text-slate-500">
                    {selectedCustomer.email || selectedCustomer.phone || "Customer"}
                  </p>
                </div>
              </header>

              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
                {messages.length === 0 && (
                  <div className="py-10 text-center text-sm text-slate-500">
                    <MessageSquare size={24} className="mx-auto mb-2 text-slate-300" />
                    No messages in this conversation yet.
                  </div>
                )}
                {messages.map((message) => {
                  const isMine = message.sender._id === user?._id;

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
                        <p className="mb-1 text-[10px] font-semibold opacity-70">
                          {isMine ? "You" : message.sender.name}
                        </p>
                        <p className="whitespace-pre-wrap break-words">{message.content}</p>
                        <p className="mt-1 text-right text-[10px] opacity-60">
                          {formatDate(message.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleReply} className="flex items-end gap-2 border-t border-slate-200 p-3">
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={2000}
                  rows={1}
                  placeholder="Reply to customer..."
                  aria-label="Reply to customer"
                  className="max-h-28 min-h-10 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  aria-label="Send reply"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? (
                    <LoaderCircle size={17} className="animate-spin" />
                  ) : (
                    <Send size={17} />
                  )}
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
              <MessageSquare size={30} className="mb-3 text-slate-300" />
              <p className="font-medium">Choose a customer conversation</p>
              <p className="mt-1 text-sm">Customer messages will appear here.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
