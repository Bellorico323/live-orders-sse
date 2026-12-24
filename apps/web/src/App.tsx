import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Home } from "./Home";

export const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Home />
    </QueryClientProvider>
  );
}
