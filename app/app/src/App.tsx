import { lazy, Suspense } from "react"
import { Route, Routes } from "react-router-dom"
import AppShell from "./components/layout/AppShell"
import CookieNotice from "./components/ui/CookieNotice"
import MarketingLayout from "./components/layout/MarketingLayout"
import OnboardingLayout from "./components/layout/OnboardingLayout"
import Arrive from "./pages/Arrive"
import Developers from "./pages/Developers"
import Home from "./pages/Home"
import Landing from "./pages/Landing"
import Leash from "./pages/Leash"
import Legal from "./pages/Legal"
import Pledge from "./pages/Pledge"
import Receive from "./pages/Receive"
import Send from "./pages/Send"
import SendOut from "./pages/SendOut"
import Settings from "./pages/Settings"
import Split from "./pages/Split"
import Wallet from "./pages/Wallet"
import Earn from "./pages/Earn"
import Stock from "./pages/Stock"
import AccountReady from "./pages/onboarding/AccountReady"
import ChooseHandle from "./pages/onboarding/ChooseHandle"
import FundAccount from "./pages/onboarding/FundAccount"
import SetupPin from "./pages/onboarding/SetupPin"
import LogIn from "./pages/onboarding/LogIn"
import SignUp from "./pages/onboarding/SignUp"

/* The one page that talks to Stellar from the browser, and the only reason
   the SDK was in the bundle everybody downloads. It is a developer page: a
   person signing up in Lagos on a phone was paying for it on every visit.
   Split out, it is fetched by the handful of people who open /debug. */
const Debug = lazy(() => import("./pages/Debug"))

function App() {
	return (
		<>
		<Routes>
			<Route element={<MarketingLayout />}>
				<Route path="/" element={<Landing />} />
				<Route path="/developers" element={<Developers />} />
				<Route path="/terms" element={<Legal doc="terms" />} />
				<Route path="/privacy" element={<Legal doc="privacy" />} />
				<Route path="/cookies" element={<Legal doc="cookies" />} />
			</Route>

			<Route element={<OnboardingLayout />}>
				<Route path="/login" element={<LogIn />} />
				<Route path="/signup" element={<SignUp />} />
				<Route path="/signup/handle" element={<ChooseHandle />} />
				<Route path="/signup/pin" element={<SetupPin />} />
				<Route path="/signup/ready" element={<AccountReady />} />
				<Route path="/signup/fund" element={<FundAccount />} />
			</Route>

			<Route element={<AppShell />}>
				<Route path="/home" element={<Home />} />
				<Route path="/wallet" element={<Wallet />} />
				<Route path="/earn" element={<Earn />} />
				<Route path="/shares" element={<Stock />} />
				<Route path="/receive" element={<Receive />} />
				<Route path="/send" element={<Send />} />
				<Route path="/send-out" element={<SendOut />} />
				<Route path="/split" element={<Split />} />
				<Route path="/leash" element={<Leash />} />
				<Route path="/pledge" element={<Pledge />} />
				<Route path="/arrive" element={<Arrive />} />
				<Route path="/settings" element={<Settings />} />
				<Route path="/debug" element={<Suspense fallback={null}><Debug /></Suspense>} />
				<Route
					path="/debug/:contractName"
					element={
						<Suspense fallback={null}>
							<Debug />
						</Suspense>
					}
				/>
			</Route>
		</Routes>
		<CookieNotice />
		</>
	)
}

export default App
