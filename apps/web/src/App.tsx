import { QueryClientProvider } from "@tanstack/react-query";
import { Home } from "./Home";
import { queryClient } from "./lib/query-client";

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Home />
    </QueryClientProvider>
  );
}
