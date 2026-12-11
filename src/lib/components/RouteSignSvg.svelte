<script lang="ts">
	import { OFFICIAL_DAV_LOGO } from '#lib/shared/dav-logo.js';
	import { formatTagDisplayNumber, type QrSvgData } from '#lib/shared/qr.js';
	import {
		A6_HEIGHT_MM,
		A6_WIDTH_MM,
		buildBottomRoundedRectPath,
		buildRoundedRectPath,
		buildTopRoundedRectPath,
		computeRouteSignLayout,
		DEFAULT_HOLD_CLEARANCE_MM,
		getFittedSubtitleFontSizePt,
		getFittedTextFontSizePt,
		getTagNumberBaselineY,
		getTagNumberFontSizePt,
		PT_TO_MM,
		ROUTE_SIGN_COLORS,
		splitSignCaptionLines
	} from '#lib/shared/route-sign.js';

	interface Props {
		tagId: number;
		qrSvg: QrSvgData;
		sectionSubtitle: string;
		caption: string;
		holdClearanceMm?: number;
		showHoldGuide?: boolean;
	}

	let {
		tagId,
		qrSvg,
		sectionSubtitle,
		caption,
		holdClearanceMm = DEFAULT_HOLD_CLEARANCE_MM,
		showHoldGuide = false
	}: Props = $props();

	const layout = $derived(computeRouteSignLayout(holdClearanceMm));
	const displayNumber = $derived(formatTagDisplayNumber(tagId));
	const cleanSubtitle = $derived(sectionSubtitle.trim());
	const subtitleFontMm = $derived(
		getFittedSubtitleFontSizePt(
			cleanSubtitle,
			layout.davSubtitleMaxWidthMm,
			layout.davSubtitleBaseFontPt
		) * PT_TO_MM
	);
	const tagNumberFontPt = $derived(getTagNumberFontSizePt(displayNumber));
	const tagNumberFontMm = $derived(tagNumberFontPt * PT_TO_MM);
	const tagNumberBaselineY = $derived(
		getTagNumberBaselineY(layout.tagNumberCenterY, tagNumberFontPt)
	);

	const captionLines = $derived(splitSignCaptionLines(caption));
	const captionMaxWidthMm = $derived(layout.qrCard.w - 3.6);
	const captionLine1FontMm = $derived(
		getFittedTextFontSizePt(captionLines[0] ?? '', captionMaxWidthMm, 8.4, 5.8, 0.215) * PT_TO_MM
	);
	const captionLine2FontMm = $derived(
		getFittedTextFontSizePt(captionLines[1] ?? '', captionMaxWidthMm, 8.4, 5.8, 0.215) * PT_TO_MM
	);

	const davScale = $derived(layout.davLogoBox.w / OFFICIAL_DAV_LOGO.cropWidth);
	const davTranslateX = $derived(layout.davLogoBox.x - OFFICIAL_DAV_LOGO.cropX * davScale);
	const davTranslateY = $derived(layout.davLogoBox.y - OFFICIAL_DAV_LOGO.cropY * davScale);
	const qrScale = $derived(layout.qrDrawRect.w / qrSvg.viewBoxSize);

	const einstiegPath = $derived(
		buildRoundedRectPath(
			layout.einstiegBox.x,
			layout.einstiegBox.y,
			layout.einstiegBox.w,
			layout.einstiegBox.h,
			layout.einstiegBox.rx ?? 2.4
		)
	);
	const einstiegAccentPath = $derived(
		buildRoundedRectPath(
			layout.einstiegAccent.x,
			layout.einstiegAccent.y,
			layout.einstiegAccent.w,
			layout.einstiegAccent.h,
			layout.einstiegAccent.rx ?? 0.62
		)
	);
	const schrauberPath = $derived(
		buildRoundedRectPath(
			layout.schrauberBox.x,
			layout.schrauberBox.y,
			layout.schrauberBox.w,
			layout.schrauberBox.h,
			layout.schrauberBox.rx ?? 2.4
		)
	);
	const schrauberAccentPath = $derived(
		buildRoundedRectPath(
			layout.schrauberAccent.x,
			layout.schrauberAccent.y,
			layout.schrauberAccent.w,
			layout.schrauberAccent.h,
			layout.schrauberAccent.rx ?? 0.62
		)
	);
	const schwierigkeitPath = $derived(
		buildRoundedRectPath(
			layout.schwierigkeitBox.x,
			layout.schwierigkeitBox.y,
			layout.schwierigkeitBox.w,
			layout.schwierigkeitBox.h,
			layout.schwierigkeitBox.rx ?? 2.6
		)
	);
	const schwierigkeitAccentPath = $derived(
		buildRoundedRectPath(
			layout.schwierigkeitAccent.x,
			layout.schwierigkeitAccent.y,
			layout.schwierigkeitAccent.w,
			layout.schwierigkeitAccent.h,
			layout.schwierigkeitAccent.rx ?? 0.62
		)
	);
	const qrCardPath = $derived(
		buildRoundedRectPath(
			layout.qrCard.x,
			layout.qrCard.y,
			layout.qrCard.w,
			layout.qrCard.h,
			layout.qrCard.rx ?? 2.6
		)
	);
	const qrTopWhitePath = $derived(
		buildTopRoundedRectPath(
			layout.qrCard.x,
			layout.qrCard.y,
			layout.qrCard.w,
			layout.qrSplitY - layout.qrCard.y,
			layout.qrCard.rx ?? 2.6
		)
	);
	const qrBottomGreenPath = $derived(
		buildBottomRoundedRectPath(
			layout.qrCard.x,
			layout.qrSplitY,
			layout.qrCard.w,
			layout.qrCard.y + layout.qrCard.h - layout.qrSplitY,
			layout.qrCard.rx ?? 2.6
		)
	);
</script>

<svg
	class="route-sign-svg"
	viewBox="0 0 {A6_WIDTH_MM} {A6_HEIGHT_MM}"
	xmlns="http://www.w3.org/2000/svg"
	role="img"
	aria-label="A6-Routenschild {displayNumber}"
>
	<!-- Pure white A6 canvas -->
	<rect width={A6_WIDTH_MM} height={A6_HEIGHT_MM} fill={ROUTE_SIGN_COLORS.white.hex} />

	<!-- Optional screen-only guide showing the blank top hold clearance area (omitted in print & PDF) -->
	{#if showHoldGuide}
		{@const guideY = Math.min(3, Math.max(1.5, layout.holdClearanceMm * 0.14))}
		{@const guideH = Math.max(8, layout.holdClearanceMm - guideY - 1.8)}
		<g class="no-print hold-guide" aria-hidden="true">
			<rect
				x={layout.marginXMm}
				y={guideY}
				width={layout.contentWidthMm}
				height={guideH}
				rx="2.2"
				fill="#f8f6ef"
				stroke="#c7b589"
				stroke-width="0.35"
				stroke-dasharray="1.6 1.2"
			/>
			<text
				x={A6_WIDTH_MM / 2}
				y={guideY + guideH / 2 - (guideH >= 15 ? 0.8 : -0.8)}
				text-anchor="middle"
				fill="#7d6833"
				font-family="var(--font-sans)"
				font-weight="700"
				font-size={6.8 * PT_TO_MM}
			>
				Freier Griffbereich ({layout.holdClearanceMm} mm)
			</text>
			{#if guideH >= 15}
				<text
					x={A6_WIDTH_MM / 2}
					y={guideY + guideH / 2 + 2.5}
					text-anchor="middle"
					fill="#8f7c4a"
					font-family="var(--font-sans)"
					font-weight="600"
					font-size={5.5 * PT_TO_MM}
				>
					Nur Vorschau-Hilfslinie – wird nicht mitgedruckt
				</text>
			{/if}
		</g>
	{/if}

	<!-- 1. Header Left: Official DAV Vector Logo (DAVLogo-cl_RGB.svg) + dynamic section subtitle -->
	<g
		role="img"
		aria-label="Deutscher Alpenverein"
		transform="translate({davTranslateX} {davTranslateY}) scale({davScale})"
	>
		<title>Deutscher Alpenverein</title>
		<path d={OFFICIAL_DAV_LOGO.emblemPath} fill={ROUTE_SIGN_COLORS.davGreen.hex} />
		<path d={OFFICIAL_DAV_LOGO.wordmarkPath} fill={ROUTE_SIGN_COLORS.black.hex} />
	</g>

	{#if cleanSubtitle}
		<text
			x={layout.davSubtitlePos.x}
			y={layout.davSubtitlePos.y}
			fill={ROUTE_SIGN_COLORS.black.hex}
			font-family="'DAV Section Sans', 'Fira Sans Condensed', var(--font-sans)"
			font-weight="400"
			font-size={subtitleFontMm}
		>
			{cleanSubtitle}
		</text>
	{/if}

	<!-- 2. Header Right: Giant naked route number (readable from across the gym) -->
	<text
		x={layout.tagNumberRightX}
		y={tagNumberBaselineY}
		text-anchor="end"
		fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
		font-family="var(--font-mono)"
		font-weight="800"
		font-size={tagNumberFontMm}
	>
		{displayNumber}
	</text>

	<!-- 3. Two-tone alpine accent divider (green segment matches exact DAV logo width) -->
	<line
		x1={layout.marginXMm}
		y1={layout.dividerY}
		x2={layout.dividerGreenEndX}
		y2={layout.dividerY}
		stroke={ROUTE_SIGN_COLORS.davGreen.hex}
		stroke-width="0.85"
	/>
	<line
		x1={layout.dividerGreenEndX}
		y1={layout.dividerY}
		x2={layout.dividerEndX}
		y2={layout.dividerY}
		stroke={ROUTE_SIGN_COLORS.dividerMuted.hex}
		stroke-width="0.4"
	/>

	<!-- 4. Middle Row: Pure-white Edding writing boxes (Einstieg + Schrauber) -->
	<path
		d={einstiegPath}
		fill={ROUTE_SIGN_COLORS.white.hex}
		stroke={ROUTE_SIGN_COLORS.fieldBorder.hex}
		stroke-width="0.5"
	/>
	<path d={einstiegAccentPath} fill={ROUTE_SIGN_COLORS.davGreen.hex} />
	<text
		x={layout.einstiegLabelPos.x}
		y={layout.einstiegLabelPos.y}
		fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.8 * PT_TO_MM}
	>
		EINSTIEG
	</text>

	<path
		d={schrauberPath}
		fill={ROUTE_SIGN_COLORS.white.hex}
		stroke={ROUTE_SIGN_COLORS.fieldBorder.hex}
		stroke-width="0.5"
	/>
	<path d={schrauberAccentPath} fill={ROUTE_SIGN_COLORS.davGreen.hex} />
	<text
		x={layout.schrauberLabelPos.x}
		y={layout.schrauberLabelPos.y}
		fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.8 * PT_TO_MM}
	>
		SCHRAUBER
	</text>

	<!-- 5. Bottom Left: Hero Writable Field "Schwierigkeit (UIAA)" (dark-green frame, same 0.5mm border weight) -->
	<path
		d={schwierigkeitPath}
		fill={ROUTE_SIGN_COLORS.white.hex}
		stroke={ROUTE_SIGN_COLORS.forest.hex}
		stroke-width="0.5"
	/>
	<path d={schwierigkeitAccentPath} fill={ROUTE_SIGN_COLORS.forest.hex} />
	<text
		x={layout.schwierigkeitLabelPos.x}
		y={layout.schwierigkeitLabelPos.y}
		fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.8 * PT_TO_MM}
	>
		SCHWIERIGKEIT (UIAA)
	</text>

	<!-- 6. Bottom Right: Single unified QR Scan Card (white top, crisp divider, pale-green footer) -->
	<path d={qrTopWhitePath} fill={ROUTE_SIGN_COLORS.white.hex} />
	<path d={qrBottomGreenPath} fill={ROUTE_SIGN_COLORS.qrFooterFill.hex} />
	<line
		x1={layout.qrCard.x}
		y1={layout.qrSplitY}
		x2={layout.qrCard.x + layout.qrCard.w}
		y2={layout.qrSplitY}
		stroke={ROUTE_SIGN_COLORS.qrCardBorder.hex}
		stroke-width="0.45"
	/>
	<path d={qrCardPath} fill="none" stroke={ROUTE_SIGN_COLORS.qrCardBorder.hex} stroke-width="0.5" />

	<g
		class="sign-qr-vector"
		transform="translate({layout.qrDrawRect.x} {layout.qrDrawRect.y}) scale({qrScale})"
		shape-rendering="crispEdges"
	>
		<rect width={qrSvg.viewBoxSize} height={qrSvg.viewBoxSize} fill={ROUTE_SIGN_COLORS.white.hex} />
		<path d={qrSvg.pathData} fill={ROUTE_SIGN_COLORS.black.hex} />
	</g>

	{#if captionLines.length === 1}
		<text
			x={layout.qrCaptionCenterX}
			y={layout.qrCaptionSingleY}
			text-anchor="middle"
			fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="700"
			font-size={captionLine1FontMm}
		>
			{captionLines[0]}
		</text>
	{:else if captionLines.length >= 2}
		<text
			x={layout.qrCaptionCenterX}
			y={layout.qrCaptionLine1Y}
			text-anchor="middle"
			fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="700"
			font-size={captionLine1FontMm}
		>
			{captionLines[0]}
		</text>
		<text
			x={layout.qrCaptionCenterX}
			y={layout.qrCaptionLine2Y}
			text-anchor="middle"
			fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="700"
			font-size={captionLine2FontMm}
		>
			{captionLines[1]}
		</text>
	{/if}
</svg>

<style>
	@font-face {
		font-family: 'DAV Section Sans';
		font-style: normal;
		font-weight: 400;
		font-display: block;
		src: url('../assets/fonts/FiraSansCondensed-Regular.ttf') format('truetype');
	}

	.route-sign-svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
