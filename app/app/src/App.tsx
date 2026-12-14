import { Route, Routes } from "react-router-dom"
import AppShell from "./components/layout/AppShell"
import MarketingLayout from "./components/layout/MarketingLayout"
import OnboardingLayout from "./components/layout/OnboardingLayout"
import Debug from "./pages/Debug"
import Developers from "./pages/Developers"
import Home from "./pages/Home"
import Landing from "./pages/Landing"
import Legal from "./pages/Legal"
import AccountReady from "./pages/onboarding/AccountReady"
import ChooseHandle from "./pages/onboarding/ChooseHandle"
import FundAccount from "./pages/onboarding/FundAccount"
import SetupPin from "./pages/onboarding/SetupPin"
import SignUp from "./pages/onboarding/SignUp"

function App() {
	return (
		<Routes>
			<Route element={<MarketingLayout />}>
				<Route path="/" element={<Landing />} />
				<Route path="/developers" element={<Developers />} />
				<Route path="/terms" element={<Legal doc="terms" />} />
				<Route path="/privacy" element={<Legal doc="privacy" />} />
			</Route>

			<Route element={<OnboardingLayout />}>
				<Route path="/signup" element={<SignUp />} />
				<Route path="/signup/handle" element={<ChooseHandle />} />
				<Route path="/signup/pin" element={<SetupPin />} />
				<Route path="/signup/ready" element={<AccountReady />} />
				<Route path="/signup/fund" element={<FundAccount />} />
			</Route>

			<Route element={<AppShell />}>
				<Route path="/home" element={<Home />} />
				<Route path="/debug" element={<Debug />} />
				<Route path="/debug/:contractName" element={<Debug />} />
			</Route>
		</Routes>
	)
}

export default App
