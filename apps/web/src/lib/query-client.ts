import { QueryClient } from "@tanstack/react-query";

// Num módulo próprio (e não no App.tsx) para o HMR do Home/App não recriar o
// client e zerar o cache.
export const queryClient = new QueryClient();
