import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router-dom"
import "./styles/fonts.css"
import "./styles/theme.css"
import App from "./App.tsx"
import { AccountProvider } from "./providers/AccountProvider.tsx"
import { NotificationProvider } from "./providers/NotificationProvider.tsx"
import { RatesProvider } from "./providers/RatesProvider.tsx"

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: false,
		},
	},
})

createRoot(document.getElementById("root") as HTMLElement).render(
	<StrictMode>
		<NotificationProvider>
			<QueryClientProvider client={queryClient}>
					<AccountProvider>
						<RatesProvider>
							<BrowserRouter>
								<App />
							</BrowserRouter>
						</RatesProvider>
					</AccountProvider>
			</QueryClientProvider>
		</NotificationProvider>
	</StrictMode>,
)
