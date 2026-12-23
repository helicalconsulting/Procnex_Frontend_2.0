import './ReportsPage.css';
// import { ProcnexAiReportsWidget } from '../../components/reports/ProcnexAiReportsWidget';
import { RepnexAiAnalytics } from '../../components/reports/RepnexAiAnalytics';

export default function ReportsPage() {
  return (
    <div className="w-full min-h-full">
      {/* <ProcnexAiReportsWidget /> */}
      <RepnexAiAnalytics />
    </div>
  );
}
