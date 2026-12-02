import Snowfall from './Snowfall';
import './holiday-scenes.css';

export function NewYear() {
	return <div className="holiday-fireworks"><i /><i /><i /></div>;
}

export function LabourDay() {
	return <div className="holiday-pinwheels"><i /><i /></div>;
}

export function MidAutumn() {
	return <div className="holiday-moon" />;
}

export function NationalDay() {
	return <div className="holiday-lanterns"><i /><i /></div>;
}

export function Christmas() {
	return <><Snowfall /><div className="holiday-evergreens"><i /><i /><i /></div></>;
}

export function MemorialDay() {
	return null;
}
