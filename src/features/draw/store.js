import { createEvent, createStore } from 'effector';

export const DRAWING_TYPE = 'drawing';
export const EDITING_TYPE = 'geometry_edit';

export const startDrawing = createEvent();
export const cancelDrawing = createEvent();

export const startGeometryEdit = createEvent();
export const cancelGeometryEdit = createEvent();
export const finishGeometryEdit = createEvent();

export const $drawingState = createStore(null)
	.on(startDrawing, (_, layer) => ({ type: DRAWING_TYPE, layer, start: true }))
	.on(cancelDrawing, () => null)
	.on(startGeometryEdit, (_, { feature, layer, fromProperties = false }) => ({
		type: EDITING_TYPE,
		feature,
		layer,
		fromProperties,
		start: true,
	}))
	.on(finishGeometryEdit, prevState => {
		if (prevState && prevState.type === EDITING_TYPE) {
			return {
				...prevState,
				start: false,
			};
		}
		return null;
	})
	.on(cancelGeometryEdit, () => null);
