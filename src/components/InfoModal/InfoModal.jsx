import React from 'react';
import { Modal } from 'antd';
import { useUnit } from 'effector-react';
import { DARK_BLUE } from '../../consts/style.js';
import { $infoModalVisible, closeInfoModal } from './store.js'; // пути поправь
import './InfoModal.css';

export function InfoModal() {
	const visible = useUnit($infoModalVisible);

	return (
		<Modal
			className="info-modal"
			open={visible}
			onCancel={closeInfoModal}
			onOk={closeInfoModal}
			title="О приложении"
			okText="OK"
			okButtonProps={{ style: { backgroundColor: DARK_BLUE, borderColor: DARK_BLUE } }}
			cancelButtonProps={{ style: { display: 'none' } }}
			centered
		>
			<div>
				СГИО.Декстоп 1.0.0
				<br />
				ООО &quot;Геосервис-Информ&quot;
				<br />
				О любых проблемах пишите на почту support@corelight.ru
				<br />
			</div>
		</Modal>
	);
}
