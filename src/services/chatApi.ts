import API from "./Api";

export interface ChatSender {
  _id: string;
  name: string;
  role: string;
}

export interface ChatMessage {
  _id: string;
  threadUser: string | null;
  sender: ChatSender;
  content: string;
  audience: "private" | "broadcast";
  createdAt: string;
}

export interface ChatCustomer {
  _id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  avatar?: string | null;
  latestMessage: {
    content: string;
    createdAt: string;
    sender: string;
  } | null;
}

interface DataResponse<T> {
  success: boolean;
  data: T;
}

export async function getMyChatMessages(): Promise<ChatMessage[]> {
  const response = await API.get<DataResponse<ChatMessage[]>>("/chat/messages");
  return response.data.data;
}

export async function sendCustomerMessage(content: string): Promise<ChatMessage> {
  const response = await API.post<DataResponse<ChatMessage>>("/chat/messages", {
    content,
  });
  return response.data.data;
}

export async function getAdminConversations(search: string): Promise<ChatCustomer[]> {
  const response = await API.get<DataResponse<ChatCustomer[]>>(
    "/chat/admin/conversations",
    { params: search.trim() ? { search: search.trim() } : undefined },
  );
  return response.data.data;
}

export async function getAdminConversationMessages(
  customerId: string,
): Promise<ChatMessage[]> {
  const response = await API.get<DataResponse<ChatMessage[]>>(
    `/chat/admin/conversations/${customerId}`,
  );
  return response.data.data;
}

export async function sendAdminMessage(
  customerId: string,
  content: string,
): Promise<ChatMessage> {
  const response = await API.post<DataResponse<ChatMessage>>(
    `/chat/admin/conversations/${customerId}`,
    { content },
  );
  return response.data.data;
}

export async function broadcastAdminMessage(content: string): Promise<ChatMessage> {
  const response = await API.post<DataResponse<ChatMessage>>(
    "/chat/admin/broadcast",
    { content },
  );
  return response.data.data;
}
