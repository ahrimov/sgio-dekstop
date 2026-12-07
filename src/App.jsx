import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LoadingProvider, useLoading } from './components/LoadingScreen/LoadingContext.js';
import { LoadingScreen } from './components/LoadingScreen/LoadingScreen.jsx';
import { setProgressCallbacks, setConfigUpdateCallback } from './legacy/XMLParser.js';
import { setDBProgressCallbacks, loadAllLayers } from './legacy/DBManage.js';
import { ConfigProvider, Modal } from 'antd';
import { ConfigProvider as AppConfigProvider, useConfig } from './context/ConfigContext.jsx';
import { MessageProvider } from './context/MessageContext.jsx';
import MapComponent from './components/Map/MapComponent.js';
import LayersPanel from './components/LayersPanel/LayersPanel.jsx';
import { layers } from './legacy/globals.js';
import { Button } from 'antd';
import { MenuOutlined } from '@ant-design/icons';
import './App.css';
import { FeatureTable } from './components/FeatureTable/FeatureTable.jsx';
import ruRU from 'antd/es/locale/ru_RU';
import { useUnit } from 'effector-react';
import { InfoAttributeView } from './components/InfoAttributeView/InfoAttributeView.jsx';
import { $featureSelectorData, openFeatureSelector } from './store/openFeatureSelectronEvent.js';
import { FeaturesSelector } from './components/FeatureSelector/FeatureSelector.jsx';
import { $numberOfLayers } from './store/numberOfLayers.js';
import { $infoFeature, showInfo } from './store/featuredInfoEvent.js';
import { Taskbar } from './components/WindowControls/taskbar.jsx';
import { InfoModal } from './components/InfoModal/InfoModal.jsx';
import { AttributeComparisonDialog } from './components/KMLImport/AttributeComparisonDialog.jsx';
import {
	$kmlImportDialogData,
	closeKMLImportDialog,
	acceptKMLImport,
} from './store/kmlImportDialog.js';
import { importKML } from './legacy/KMLadapter.js';
import { KMLImportProgress } from './components/KMLImport/KMLImportProgress.jsx';
import {
	$kmlImportProgress,
	startKMLImport,
	updateKMLImportProgress,
	finishKMLImport,
} from './store/kmlImportProgress.js';
import ModalDialog from './components/ModalDialog/ModalDialog.jsx';
import { EditGeometryPanel } from './components/EditGeometryPanel/EditgeometryPanel.jsx';
import {
	$editGeometryPanelVisible,
	closeEditGeometryPanel,
} from './components/EditGeometryPanel/store.js';
import { ILIImportDialog } from './components/ILIImport/ILIImportDialog.jsx';
import { ILIImportProgress } from './components/ILIImport/ILIImportProgress.jsx';
import { ILIReverseDialog } from './components/ILIReverse/ILIReverseDialog.jsx';
import { ILIReverseProgress } from './components/ILIReverse/ILIReverseProgress.jsx';
import { VirtMarkerRecalcProgress } from './components/VirtMarker/VirtMarkerRecalcProgress.jsx';
import { getDbPath } from './legacy/DBManage.js';
import { ActivationDialog } from './components/Activation/ActivationDialog.jsx';

const IS_PROD_BUILD = import.meta.env.SGIO_BUILD_PROFILE === 'prod';

const AppContent = () => {
	const { loadingState, startLoading, updateProgress, finishLoading } = useLoading();
	const { updateConfig } = useConfig();
	const [showLayersPanel, setShowLayersPanel] = useState(true);
	const [activationDialogOpen, setActivationDialogOpen] = useState(false);
	const [activeLayer, setActiveLayer] = useState(null);
	const tableWrapperRef = useRef(null);
	const infoFeature = useUnit($infoFeature);
	const featureSelectorData = useUnit($featureSelectorData);
	const numberOfLayers = useUnit($numberOfLayers);
	const kmlImportDialogData = useUnit($kmlImportDialogData);
	const kmlImportProgress = useUnit($kmlImportProgress);
	const isEditGeometryPanelVisible = useUnit($editGeometryPanelVisible);

	useEffect(() => {
		setProgressCallbacks({
			onStart: startLoading,
			onProgress: updateProgress,
			onFinish: finishLoading,
		});

		setConfigUpdateCallback(updateConfig);

		setDBProgressCallbacks(updateProgress, () => {});

		window.showAlert = (title, message) => {
			Modal.error({
				title: title,
				content: message,
				okText: 'OK',
				width: 400,
			});
		};

		return () => {
			window.showAlert = null;
		};
	}, [startLoading, updateProgress, finishLoading]);

	useEffect(() => {
		async function loadLayers() {
			try {
				startLoading(layers.length, 'Загрузка данных из базы данных');
				await loadAllLayers(layers);
				finishLoading();
			} catch (error) {
				console.error('Ошибка загрузки слоев:', error);
				finishLoading();
			}
		}

		if (numberOfLayers && numberOfLayers === layers.length) {
			loadLayers();
		}
	}, [numberOfLayers, layers.length]);

	const toggleLayersPanel = () => {
		setShowLayersPanel(!showLayersPanel);
	};

	const closeLayersPanel = () => {
		setShowLayersPanel(false);
	};

	const handleFeaturesClick = layer => {
		setActiveLayer(layer);
		requestAnimationFrame(() => {
			const tableWrapper = tableWrapperRef.current;
			const scrollContainer = tableWrapper?.closest('.app-container');

			if (!tableWrapper || !scrollContainer) return;

			const tableTop =
				tableWrapper.getBoundingClientRect().top -
				scrollContainer.getBoundingClientRect().top +
				scrollContainer.scrollTop;

			scrollContainer.scrollTo({
				top: tableTop - scrollContainer.clientHeight * 0.2,
				behavior: 'smooth',
			});
		});
	};

	const handleAcceptKMLImport = async dict => {
		if (!kmlImportDialogData) return;

		const { layerId, features } = kmlImportDialogData;

		const loadingCallbacks = {
			startLoading: (total, message) => startKMLImport({ total, message }),
			updateProgress: (current, message) => updateKMLImportProgress({ current, message }),
			finishLoading: () => finishKMLImport(),
		};

		acceptKMLImport();

		await importKML(layerId, dict, features, loadingCallbacks);
	};

	return (
		<ConfigProvider
			locale={ruRU}
			theme={{
				components: {
					Message: {
						contentBg: '#fff',
						contentPadding: '10px 16px',
						zIndexPopup: 10000000000,
					},
				},
			}}
		>
			<MessageProvider>
				<div className="app">
					{!showLayersPanel && (
						<div className="app-controls">
							<Button
								type="primary"
								icon={<MenuOutlined />}
								onClick={toggleLayersPanel}
								className="layers-toggle-btn"
							>
								Слои
							</Button>
						</div>
					)}
					{loadingState.total && !loadingState.visible ? (
						<div className="app-container">
							<div className="top-row">
								{showLayersPanel && (
									<div className="layers-panel-wrapper">
										<LayersPanel
											layers={layers}
											onClose={closeLayersPanel}
											handleFeaturesClick={handleFeaturesClick}
										/>
									</div>
								)}
								<div
									className={`map-content ${showLayersPanel ? 'with-panel' : ''}`}
								>
									<MapComponent
										onOpenActivation={() => setActivationDialogOpen(true)}
									/>
								</div>
							</div>
							{activeLayer && (
								<div ref={tableWrapperRef} className="table-wrapper">
									<FeatureTable key={activeLayer.id} layer={activeLayer} />
								</div>
							)}
						</div>
					) : null}
					{infoFeature && (
						<InfoAttributeView
							featureId={infoFeature.featureId}
							layer={infoFeature.layer}
							featuresByLayer={infoFeature.featuresByLayer}
							clickCoordinate={infoFeature.clickCoordinate}
							onClose={() => showInfo(null)}
						/>
					)}

					{featureSelectorData?.length && (
						<FeaturesSelector
							featuresByLayer={featureSelectorData}
							onClose={() => openFeatureSelector(null)}
						/>
					)}

					{isEditGeometryPanelVisible && (
						<EditGeometryPanel handleCloseButton={closeEditGeometryPanel} />
					)}

					<Taskbar />
					<InfoModal />

					<KMLImportProgress
						visible={kmlImportProgress.visible}
						message={kmlImportProgress.message}
						current={kmlImportProgress.current}
						total={kmlImportProgress.total}
					/>

					{kmlImportDialogData && (
						<AttributeComparisonDialog
							visible={!!kmlImportDialogData}
							onClose={closeKMLImportDialog}
							layerAttributes={kmlImportDialogData.layerAttributes || []}
							kmlProperties={kmlImportDialogData.properties || []}
							features={kmlImportDialogData.features || []}
							onAccept={handleAcceptKMLImport}
						/>
					)}

					<LoadingScreen
						visible={loadingState.visible}
						current={loadingState.current}
						total={loadingState.total}
						currentFile={loadingState.currentFile}
						message={loadingState.message}
					/>
					<ILIImportDialog dbPath={getDbPath()} />
					<ILIImportProgress />
					<VirtMarkerRecalcProgress />
					<ILIReverseDialog dbPath={getDbPath()} />
					<ILIReverseProgress />

					<ModalDialog />
					<ActivationDialog
						open={activationDialogOpen}
						onClose={() => setActivationDialogOpen(false)}
					/>
				</div>
			</MessageProvider>
		</ConfigProvider>
	);
};

const AppBootstrap = () => {
	const [licenseState, setLicenseState] = useState(IS_PROD_BUILD ? 'checking' : 'active');
	const [licenseError, setLicenseError] = useState('');
	const started = useRef(false);

	const startApp = useCallback(() => {
		if (started.current) return;
		started.current = true;
		window.legacyApp.initialize();
		setLicenseState('active');
	}, []);

	const checkLicense = useCallback(async () => {
		setLicenseState('checking');
		setLicenseError('');
		try {
			const status = await window.electronAPI.getLicenseStatus();
			if (status.state === 'active') startApp();
			else setLicenseState('activation');
		} catch (error) {
			setLicenseError(`Не удалось проверить активацию: ${error.message}`);
			setLicenseState('error');
		}
	}, [startApp]);

	useEffect(() => {
		if (IS_PROD_BUILD) checkLicense();
		else startApp();
	}, [checkLicense, startApp]);

	if (licenseState === 'active') return <AppContent />;
	return (
		<ConfigProvider locale={ruRU}>
			<div className="activation-gate">
				{licenseState === 'checking' && (
					<div className="activation-gate-message">Проверка активации...</div>
				)}
				{licenseState === 'error' && (
					<div className="activation-gate-message">
						<p>{licenseError}</p>
						<button
							type="button"
							className="modal-dialog-button modal-dialog-button-confirm"
							onClick={checkLicense}
						>
							Повторить
						</button>
					</div>
				)}
				<ActivationDialog
					open={licenseState === 'activation'}
					required
					onActivated={startApp}
				/>
			</div>
		</ConfigProvider>
	);
};

export const App = () => {
	return (
		<AppConfigProvider>
			<LoadingProvider>
				<AppBootstrap />
			</LoadingProvider>
		</AppConfigProvider>
	);
};

export default App;
