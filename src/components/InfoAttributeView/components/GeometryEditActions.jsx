import React from 'react';
import { Space, Button, ConfigProvider } from 'antd';
import { CheckOutlined } from '@ant-design/icons';
import deleteIcon from '../../../assets/resources/images/assets/delete.png';
import { DARK_BLUE } from '../../../consts/style.js';

const actionButtonTheme = { token: { colorPrimary: DARK_BLUE } };

/**
 * Component for rendering geometry editing action buttons
 * @param {Function} handleCancelEditGeometry - Handler for cancel action
 * @param {Function} finishGeometryEdit - Handler for finish editing action
 * @param {boolean} loading - Loading state
 */
export function GeometryEditActions({ handleCancelEditGeometry, finishGeometryEdit, loading }) {
	return (
		<ConfigProvider theme={actionButtonTheme}>
			<Space key="geometry-actions">
				<Button
					type="primary"
					onClick={handleCancelEditGeometry}
					icon={
						<img
							src={deleteIcon}
							alt=""
							width={20}
							height={20}
							style={{ transform: 'translateY(2px)' }}
						/>
					}
				>
					Отменить
				</Button>
				<Button
					type="primary"
					onClick={finishGeometryEdit}
					icon={<CheckOutlined />}
					loading={loading}
				>
					Сохранить геометрию
				</Button>
			</Space>
		</ConfigProvider>
	);
}
