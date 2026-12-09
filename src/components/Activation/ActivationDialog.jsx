import React, { useEffect, useState } from 'react';
import { Alert, Input, Modal, Tooltip } from 'antd';
import { CloseOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { DARK_BLUE, MEDIUM_DARK_BLUE } from '../../consts/style.js';
import { showConfirm } from '../../store/modalDialog.js';
import '../ModalDialog/ModalDialog.css';

const IS_DEBUG_BUILD = import.meta.env.SGIO_BUILD_PROFILE === 'debug';

export function ActivationDialog({ open, onClose, required = false, onActivated }) {
	const [step, setStep] = useState('serial');
	const [serialNumber, setSerialNumber] = useState('');
	const [requestJson, setRequestJson] = useState('');
	const [activationCode, setActivationCode] = useState('');
	const [status, setStatus] = useState({ state: 'loading' });
	const [error, setError] = useState('');
	const [savedRequestPath, setSavedRequestPath] = useState('');
	const [savingRequest, setSavingRequest] = useState(false);
	const [busy, setBusy] = useState(false);
	const [activating, setActivating] = useState(false);
	const [resetting, setResetting] = useState(false);
	const [resetDone, setResetDone] = useState(false);

	useEffect(() => {
		if (!open) return;
		let active = true;
		setStep('serial');
		setSerialNumber('');
		setRequestJson('');
		setActivationCode('');
		setStatus({ state: 'loading' });
		setError('');
		setSavedRequestPath('');
		setResetDone(false);
		window.electronAPI
			.getLicenseStatus()
			.then(savedStatus => {
				if (!active) return;
				setStatus(savedStatus);
				if (savedStatus.serialNumber) {
					setSerialNumber(current => current || savedStatus.serialNumber);
				}
			})
			.catch(cause => {
				if (active) setError(`Не удалось загрузить данные активации: ${cause.message}`);
			});
		return () => {
			active = false;
		};
	}, [open]);

	function handleClose() {
		if (!required && !busy && !savingRequest && !activating && !resetting) onClose();
	}

	async function resetActivation() {
		if (!IS_DEBUG_BUILD || resetting || busy || activating) return;
		const confirmed = await showConfirm(
			'Сбросить активацию?',
			'Сохранённая активация на этом компьютере будет удалена. При необходимости код можно ввести повторно.',
			'Сбросить',
			'Отмена'
		);
		if (!confirmed) return;
		setResetting(true);
		setError('');
		try {
			const result = await window.electronAPI.resetLicenseActivation();
			setStatus(result);
			setActivationCode('');
			setRequestJson('');
			setSavedRequestPath('');
			setResetDone(true);
		} catch (cause) {
			setError(`Не удалось сбросить активацию: ${cause.message}`);
		} finally {
			setResetting(false);
		}
	}

	async function handleContinue() {
		const serial = serialNumber.trim();
		if (!serial || busy || resetting) return;
		setError('');
		setSavedRequestPath('');
		setBusy(true);
		try {
			setRequestJson(await window.electronAPI.createActivationRequest(serial));
			setStep('code');
		} catch (cause) {
			setError(`Не удалось сформировать запрос: ${cause.message}`);
		} finally {
			setBusy(false);
		}
	}

	function handleBack() {
		if (savingRequest || activating || resetting) return;
		setError('');
		setSavedRequestPath('');
		setStep('serial');
	}

	async function saveRequest() {
		if (!requestJson || savingRequest) return;
		setSavingRequest(true);
		try {
			const filePath = await window.electronAPI.saveActivationRequest(serialNumber.trim());
			if (filePath) setSavedRequestPath(filePath);
			setError('');
		} catch (cause) {
			setError(`Не удалось сохранить запрос: ${cause.message}`);
		} finally {
			setSavingRequest(false);
		}
	}

	async function activate() {
		if (!activationCode.trim() || activating) return;
		setError('');
		setActivating(true);
		try {
			const result = await window.electronAPI.activateLicense(
				serialNumber.trim(),
				activationCode.trim()
			);
			setStatus(result);
			setActivationCode('');
			onActivated?.(result);
		} catch (cause) {
			setError(`Не удалось активировать программу: ${cause.message}`);
		} finally {
			setActivating(false);
		}
	}

	return (
		<>
			<StyledModal
				title={null}
				open={open && step === 'serial'}
				onCancel={handleClose}
				closable={false}
				width={480}
				destroyOnClose
				maskClosable={!required && !busy && !resetting}
				keyboard={!required}
				footer={
					<div className="modal-dialog-footer">
						<button
							type="button"
							className="modal-dialog-button modal-dialog-button-confirm"
							onClick={handleContinue}
							disabled={!serialNumber.trim() || busy || resetting}
						>
							{busy ? 'Подождите...' : 'Продолжить'}
						</button>
						{!required && (
							<button
								type="button"
								className="modal-dialog-button modal-dialog-button-cancel"
								onClick={handleClose}
								disabled={busy || resetting}
							>
								Отмена
							</button>
						)}
					</div>
				}
			>
				<CustomHeader>
					<HeaderTitle>Активация программы</HeaderTitle>
					{!required && (
						<ControlButton
							type="button"
							onClick={handleClose}
							title="Закрыть"
							disabled={busy || resetting}
						>
							<CloseOutlined />
						</ControlButton>
					)}
				</CustomHeader>
				<BodyWrapper>
					<FieldLabel htmlFor="sgio-serial-number">Серийный номер:</FieldLabel>
					<SerialInput
						id="sgio-serial-number"
						value={serialNumber}
						onChange={event => {
							setSerialNumber(event.target.value);
							setRequestJson('');
							setSavedRequestPath('');
							setActivationCode('');
							setError('');
							setResetDone(false);
						}}
						onPressEnter={handleContinue}
						placeholder="Введите серийный номер"
						maxLength={128}
						autoFocus
					/>
					{IS_DEBUG_BUILD && ['active', 'invalid'].includes(status.state) && (
						<ResetActionRow>
							<ResetButton
								type="button"
								onClick={resetActivation}
								disabled={resetting}
							>
								{resetting ? 'Сброс...' : 'Сбросить сохранённую активацию'}
							</ResetButton>
							<Tooltip
								title="Доступно только в дебаг версии"
								trigger={['hover', 'focus']}
							>
								<ResetHelpButton
									type="button"
									aria-label="Почему доступен сброс активации?"
								>
									<QuestionCircleOutlined />
								</ResetHelpButton>
							</Tooltip>
						</ResetActionRow>
					)}
					{resetDone && (
						<Alert
							type="success"
							showIcon
							message="Активация сброшена. Можно ввести серийный номер и активировать программу снова."
						/>
					)}
					{error && <Alert type="error" showIcon message={error} />}
				</BodyWrapper>
			</StyledModal>

			<StyledModal
				title={null}
				open={open && step === 'code'}
				onCancel={handleClose}
				closable={false}
				width={600}
				destroyOnClose
				maskClosable={!required && !savingRequest && !activating}
				keyboard={!required}
				footer={
					<div className="modal-dialog-footer">
						<button
							type="button"
							className="modal-dialog-button modal-dialog-button-confirm"
							onClick={
								status.state === 'active' && !activationCode.trim()
									? handleClose
									: activate
							}
							disabled={
								savingRequest ||
								activating ||
								(status.state !== 'active' && !activationCode.trim())
							}
						>
							{activating
								? 'Проверка...'
								: status.state === 'active' && !activationCode.trim()
									? 'Готово'
									: 'Активировать'}
						</button>
						<button
							type="button"
							className="modal-dialog-button modal-dialog-button-cancel"
							onClick={handleBack}
							disabled={savingRequest || activating}
						>
							Назад
						</button>
					</div>
				}
			>
				<CustomHeader>
					<HeaderTitle>Запрос и код активации</HeaderTitle>
					{!required && (
						<ControlButton
							type="button"
							onClick={handleClose}
							title="Закрыть"
							disabled={savingRequest || activating}
						>
							<CloseOutlined />
						</ControlButton>
					)}
				</CustomHeader>
				<BodyWrapper>
					{status.state === 'active' && (
						<Alert
							type="success"
							showIcon
							message={`Программа активирована для серийного номера ${status.serialNumber}`}
						/>
					)}
					{status.state === 'invalid' && (
						<Alert
							type="warning"
							showIcon
							message="Сохранённый код недействителен для этого компьютера. Введите новый код."
						/>
					)}
					<BodyText>
						Сохраните файл запроса в формате JSON и отправьте его автору программы.
						Полученный в ответ код вставьте в поле ниже.
					</BodyText>
					<SerialSummary>Серийный номер: {serialNumber.trim()}</SerialSummary>
					<div>
						<button
							type="button"
							className="modal-dialog-button modal-dialog-button-confirm"
							onClick={saveRequest}
							disabled={savingRequest}
						>
							{savingRequest ? 'Сохранение...' : 'Скачать запрос JSON'}
						</button>
						{savedRequestPath && (
							<SaveNotice>Файл сохранён: {savedRequestPath}</SaveNotice>
						)}
					</div>
					<Separator />
					<FieldLabel htmlFor="sgio-activation-code">Код активации</FieldLabel>
					<CodeInput
						id="sgio-activation-code"
						value={activationCode}
						onChange={event => {
							setActivationCode(event.target.value);
							setError('');
						}}
						placeholder="Вставьте полученный код"
						autoSize={{ minRows: 3, maxRows: 6 }}
						maxLength={2048}
						spellCheck={false}
					/>
					{error && <Alert type="error" showIcon message={error} />}
				</BodyWrapper>
			</StyledModal>
		</>
	);
}

const StyledModal = styled(Modal)`
	.ant-modal-content {
		overflow: hidden;
		border-radius: 8px;
		padding: 0;
		color: ${MEDIUM_DARK_BLUE} !important;
	}

	.ant-modal-body {
		padding: 0;
		max-height: calc(100vh - 170px);
		overflow-y: auto;
	}

	.ant-modal-footer {
		padding-bottom: 14px;
		padding-right: 26px;
		margin-top: 0;
	}

	.ant-modal-container {
		padding: 0 !important;
	}
`;

const CustomHeader = styled.div`
	background-color: ${DARK_BLUE};
	padding: 16px 24px;
	display: flex;
	justify-content: space-between;
	align-items: center;
	border-radius: 8px 8px 0 0;
`;

const HeaderTitle = styled.h3`
	margin: 0;
	color: white;
	font-size: 16px;
	font-weight: 500;
`;

const ControlButton = styled.button`
	background: none;
	width: 28px;
	height: 28px;
	border-radius: 4px;
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	color: #ffffff;
	transition: all 0.2s;
	border: 1px solid #ffffff;

	&:hover:not(:disabled) {
		color: #000000;
		background-color: #ffffff;
	}

	&:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}
`;

const BodyWrapper = styled.div`
	padding: 20px 24px 8px 24px;
	display: flex;
	flex-direction: column;
	gap: 14px;
`;

const BodyText = styled.p`
	margin: 0;
	font-size: 14px;
	line-height: 1.45;
	color: ${MEDIUM_DARK_BLUE};
`;

const FieldLabel = styled.label`
	font-size: 13px;
	font-weight: 500;
	color: ${MEDIUM_DARK_BLUE};
`;

const SerialInput = styled(Input)`
	color: ${MEDIUM_DARK_BLUE};
`;

const ResetActionRow = styled.div`
	align-self: flex-start;
	display: inline-flex;
	align-items: center;
	gap: 6px;
`;

const ResetButton = styled.button`
	padding: 0;
	border: 0;
	background: none;
	color: #b42318;
	font-size: 13px;
	cursor: pointer;

	&:hover:not(:disabled) {
		text-decoration: underline;
	}

	&:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}
`;

const ResetHelpButton = styled.button`
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 18px;
	height: 18px;
	padding: 0;
	border: 0;
	background: none;
	color: ${MEDIUM_DARK_BLUE};
	font-size: 14px;
	cursor: help;

	&:focus-visible {
		outline: 2px solid ${DARK_BLUE};
		outline-offset: 2px;
	}
`;

const CodeInput = styled(Input.TextArea)`
	color: ${MEDIUM_DARK_BLUE};
`;

const SerialSummary = styled.div`
	font-size: 13px;
	color: ${MEDIUM_DARK_BLUE};
	word-break: break-all;
`;

const SaveNotice = styled.span`
	display: block;
	margin-top: 8px;
	font-size: 13px;
	color: #1e7a30;
	overflow-wrap: anywhere;
`;

const Separator = styled.hr`
	width: 100%;
	border: 0;
	border-top: 1px solid #e8e8e8;
	margin: 2px 0;
`;
