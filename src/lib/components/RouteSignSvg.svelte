<script lang="ts">
	import { formatTagDisplayNumber, type QrSvgData } from '#lib/shared/qr.js';
	import {
		A6_HEIGHT_MM,
		A6_WIDTH_MM,
		buildRoundedRectPath,
		buildTopRoundedRectPath,
		computeRouteSignLayout,
		DAV_LOGO,
		DEFAULT_HOLD_CLEARANCE_MM,
		getFittedSubtitleFontSizePt,
		getFittedTextFontSizePt,
		getTagBadgeFontSizePt,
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
		getFittedSubtitleFontSizePt(cleanSubtitle, layout.davTextMaxWidthMm) * PT_TO_MM
	);
	const badgeFontMm = $derived(getTagBadgeFontSizePt(displayNumber) * PT_TO_MM);
	const captionLines = $derived(splitSignCaptionLines(caption));
	const captionMaxWidthMm = $derived(layout.qrCard.w - 4.4);
	const captionLine1FontMm = $derived(
		getFittedTextFontSizePt(
			captionLines[0] ?? '',
			captionMaxWidthMm,
			captionLines.length === 1 ? 6.4 : 6.3,
			4.6,
			0.2
		) * PT_TO_MM
	);
	const captionLine2FontMm = $derived(
		getFittedTextFontSizePt(captionLines[1] ?? '', captionMaxWidthMm, 5.7, 4.4, 0.19) * PT_TO_MM
	);

	const logoScale = $derived(layout.davBox.w / DAV_LOGO.viewBoxWidth);
	const qrDrawSizeMm = $derived(layout.qrFrame.w - layout.qrInnerInsetMm * 2);
	const qrScale = $derived(qrDrawSizeMm / qrSvg.viewBoxSize);

	const tagBadgePath = $derived(
		buildRoundedRectPath(
			layout.tagBadge.x,
			layout.tagBadge.y,
			layout.tagBadge.w,
			layout.tagBadge.h,
			layout.tagBadge.rx ?? 2.8
		)
	);
	const tagBadgeHeaderPath = $derived(
		buildTopRoundedRectPath(
			layout.tagBadge.x,
			layout.tagBadge.y,
			layout.tagBadge.w,
			layout.tagBadgeHeaderH,
			layout.tagBadge.rx ?? 2.8
		)
	);
	const einstiegPath = $derived(
		buildRoundedRectPath(
			layout.einstiegBox.x,
			layout.einstiegBox.y,
			layout.einstiegBox.w,
			layout.einstiegBox.h,
			layout.einstiegBox.rx ?? 2.6
		)
	);
	const schrauberPath = $derived(
		buildRoundedRectPath(
			layout.schrauberBox.x,
			layout.schrauberBox.y,
			layout.schrauberBox.w,
			layout.schrauberBox.h,
			layout.schrauberBox.rx ?? 2.6
		)
	);
	const schwierigkeitPath = $derived(
		buildRoundedRectPath(
			layout.schwierigkeitBox.x,
			layout.schwierigkeitBox.y,
			layout.schwierigkeitBox.w,
			layout.schwierigkeitBox.h,
			layout.schwierigkeitBox.rx ?? 3.0
		)
	);
	const schwierigkeitHeaderPath = $derived(
		buildTopRoundedRectPath(
			layout.schwierigkeitBox.x,
			layout.schwierigkeitBox.y,
			layout.schwierigkeitBox.w,
			layout.schwierigkeitHeaderH,
			layout.schwierigkeitBox.rx ?? 3.0
		)
	);
	const uiaaPillPath = $derived(
		buildRoundedRectPath(
			layout.uiaaPill.x,
			layout.uiaaPill.y,
			layout.uiaaPill.w,
			layout.uiaaPill.h,
			layout.uiaaPill.rx ?? 1.4
		)
	);
	const qrCardPath = $derived(
		buildRoundedRectPath(
			layout.qrCard.x,
			layout.qrCard.y,
			layout.qrCard.w,
			layout.qrCard.h,
			layout.qrCard.rx ?? 3.0
		)
	);
	const qrFramePath = $derived(
		buildRoundedRectPath(
			layout.qrFrame.x,
			layout.qrFrame.y,
			layout.qrFrame.w,
			layout.qrFrame.h,
			layout.qrFrame.rx ?? 2.0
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
		<g class="no-print hold-guide" aria-hidden="true">
			<rect
				x={layout.marginXMm}
				y="4"
				width={layout.contentWidthMm}
				height={Math.max(8, layout.holdClearanceMm - 6)}
				rx="2.5"
				fill="#f8f6ef"
				stroke="#c7b589"
				stroke-width="0.35"
				stroke-dasharray="1.6 1.2"
			/>
			<text
				x={A6_WIDTH_MM / 2}
				y={4 + Math.max(8, layout.holdClearanceMm - 6) / 2 - 0.8}
				text-anchor="middle"
				fill="#7d6833"
				font-family="var(--font-sans)"
				font-weight="700"
				font-size={6.4 * PT_TO_MM}
			>
				Freier Griffbereich ({layout.holdClearanceMm} mm)
			</text>
			<text
				x={A6_WIDTH_MM / 2}
				y={4 + Math.max(8, layout.holdClearanceMm - 6) / 2 + 2.4}
				text-anchor="middle"
				fill="#8f7c4a"
				font-family="var(--font-sans)"
				font-weight="500"
				font-size={5.2 * PT_TO_MM}
			>
				Nur Vorschau-Hilfslinie – wird nicht mitgedruckt
			</text>
		</g>
	{/if}

	<!-- 1. Header Left: Integrated DAV Vector Logo + dynamic section subtitle -->
	<g transform="translate({layout.davBox.x} {layout.davBox.y}) scale({logoScale})">
		<rect
			width={DAV_LOGO.viewBoxWidth}
			height={DAV_LOGO.viewBoxHeight}
			fill={ROUTE_SIGN_COLORS.davGreen.hex}
		/>
		<path d={DAV_LOGO.edelweissPetalsPath} fill={ROUTE_SIGN_COLORS.white.hex} />
		<circle
			cx={DAV_LOGO.edelweissCoreCircle.cx}
			cy={DAV_LOGO.edelweissCoreCircle.cy}
			r={DAV_LOGO.edelweissCoreCircle.r}
			fill={ROUTE_SIGN_COLORS.davGreen.hex}
		/>
		<circle
			cx={DAV_LOGO.edelweissCenterDot.cx}
			cy={DAV_LOGO.edelweissCenterDot.cy}
			r={DAV_LOGO.edelweissCenterDot.r}
			fill={ROUTE_SIGN_COLORS.white.hex}
		/>
		{#each DAV_LOGO.edelweissPollenDots as dot, i (i)}
			<circle cx={dot.cx} cy={dot.cy} r={dot.r} fill={ROUTE_SIGN_COLORS.white.hex} />
		{/each}
		<path d={DAV_LOGO.letterDOuterPath} fill={ROUTE_SIGN_COLORS.white.hex} />
		<path d={DAV_LOGO.letterDInnerPath} fill={ROUTE_SIGN_COLORS.davGreen.hex} />
		<path d={DAV_LOGO.letterAOuterPath} fill={ROUTE_SIGN_COLORS.white.hex} />
		<path d={DAV_LOGO.letterAInnerPath} fill={ROUTE_SIGN_COLORS.davGreen.hex} />
		<path d={DAV_LOGO.letterVPath} fill={ROUTE_SIGN_COLORS.white.hex} />
	</g>

	<text
		x={layout.davTitlePos.x}
		y={layout.davTitlePos.y}
		fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.0 * PT_TO_MM}
	>
		Deutscher Alpenverein
	</text>
	{#if cleanSubtitle}
		<text
			x={layout.davSubtitlePos.x}
			y={layout.davSubtitlePos.y}
			fill={ROUTE_SIGN_COLORS.inkSecondary.hex}
			font-family="var(--font-sans)"
			font-weight="500"
			font-size={subtitleFontMm}
		>
			{cleanSubtitle}
		</text>
	{/if}

	<!-- 2. Header Right: Tag Number Badge (#01..#150) -->
	<path d={tagBadgePath} fill={ROUTE_SIGN_COLORS.white.hex} />
	<path d={tagBadgeHeaderPath} fill={ROUTE_SIGN_COLORS.forest.hex} />
	<path d={tagBadgePath} fill="none" stroke={ROUTE_SIGN_COLORS.forest.hex} stroke-width="0.65" />
	<text
		x={layout.tagBadgeLabelPos.x}
		y={layout.tagBadgeLabelPos.y}
		text-anchor="middle"
		fill={ROUTE_SIGN_COLORS.white.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={5.4 * PT_TO_MM}
		letter-spacing="0.22"
	>
		SCHILD
	</text>
	<text
		x={layout.tagBadgeNumberPos.x}
		y={layout.tagBadgeNumberPos.y}
		text-anchor="middle"
		fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
		font-family="var(--font-mono)"
		font-weight="800"
		font-size={badgeFontMm}
	>
		{displayNumber}
	</text>

	<!-- 3. Two-tone alpine accent divider -->
	<line
		x1={layout.marginXMm}
		y1={layout.dividerY}
		x2={layout.dividerGreenEndX}
		y2={layout.dividerY}
		stroke={ROUTE_SIGN_COLORS.davGreen.hex}
		stroke-width="0.75"
	/>
	<line
		x1={layout.dividerGreenEndX}
		y1={layout.dividerY}
		x2={layout.dividerEndX}
		y2={layout.dividerY}
		stroke={ROUTE_SIGN_COLORS.dividerMuted.hex}
		stroke-width="0.35"
	/>

	<!-- 4. Middle Row: Pure-white Edding writing boxes (Einstieg + Schrauber) -->
	<path
		d={einstiegPath}
		fill={ROUTE_SIGN_COLORS.white.hex}
		stroke={ROUTE_SIGN_COLORS.fieldBorder.hex}
		stroke-width="0.45"
	/>
	<rect
		x={layout.einstiegAccent.x}
		y={layout.einstiegAccent.y}
		width={layout.einstiegAccent.w}
		height={layout.einstiegAccent.h}
		rx={layout.einstiegAccent.rx}
		fill={ROUTE_SIGN_COLORS.davGreen.hex}
	/>
	<text
		x={layout.einstiegLabelPos.x}
		y={layout.einstiegLabelPos.y}
		fill={ROUTE_SIGN_COLORS.inkSecondary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={6.2 * PT_TO_MM}
		letter-spacing="0.16"
	>
		EINSTIEG
	</text>

	<path
		d={schrauberPath}
		fill={ROUTE_SIGN_COLORS.white.hex}
		stroke={ROUTE_SIGN_COLORS.fieldBorder.hex}
		stroke-width="0.45"
	/>
	<rect
		x={layout.schrauberAccent.x}
		y={layout.schrauberAccent.y}
		width={layout.schrauberAccent.w}
		height={layout.schrauberAccent.h}
		rx={layout.schrauberAccent.rx}
		fill={ROUTE_SIGN_COLORS.davGreen.hex}
	/>
	<text
		x={layout.schrauberLabelPos.x}
		y={layout.schrauberLabelPos.y}
		fill={ROUTE_SIGN_COLORS.inkSecondary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={6.2 * PT_TO_MM}
		letter-spacing="0.16"
	>
		SCHRAUBER
	</text>

	<!-- 5. Bottom Left: Hero Writable Field "Schwierigkeit (UIAA)" -->
	<path d={schwierigkeitPath} fill={ROUTE_SIGN_COLORS.white.hex} />
	<path d={schwierigkeitHeaderPath} fill={ROUTE_SIGN_COLORS.gradeHeaderFill.hex} />
	<line
		x1={layout.schwierigkeitBox.x}
		y1={layout.schwierigkeitBox.y + layout.schwierigkeitHeaderH}
		x2={layout.schwierigkeitBox.x + layout.schwierigkeitBox.w}
		y2={layout.schwierigkeitBox.y + layout.schwierigkeitHeaderH}
		stroke={ROUTE_SIGN_COLORS.gradeHeaderRule.hex}
		stroke-width="0.3"
	/>
	<path
		d={schwierigkeitPath}
		fill="none"
		stroke={ROUTE_SIGN_COLORS.forest.hex}
		stroke-width="0.65"
	/>
	<text
		x={layout.schwierigkeitLabelPos.x}
		y={layout.schwierigkeitLabelPos.y}
		fill={ROUTE_SIGN_COLORS.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={6.3 * PT_TO_MM}
		letter-spacing="0.14"
	>
		SCHWIERIGKEIT
	</text>
	<path d={uiaaPillPath} fill={ROUTE_SIGN_COLORS.forest.hex} />
	<text
		x={layout.uiaaTextPos.x}
		y={layout.uiaaTextPos.y}
		text-anchor="middle"
		fill={ROUTE_SIGN_COLORS.white.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={5.3 * PT_TO_MM}
		letter-spacing="0.15"
	>
		UIAA
	</text>

	<!-- 6. Bottom Right: QR Scan Panel with Error-Correction-H vector QR code -->
	<path
		d={qrCardPath}
		fill={ROUTE_SIGN_COLORS.qrCardFill.hex}
		stroke={ROUTE_SIGN_COLORS.qrCardBorder.hex}
		stroke-width="0.45"
	/>
	<path
		d={qrFramePath}
		fill={ROUTE_SIGN_COLORS.white.hex}
		stroke={ROUTE_SIGN_COLORS.qrInnerBorder.hex}
		stroke-width="0.3"
	/>
	<g
		class="sign-qr-vector"
		transform="translate({layout.qrFrame.x + layout.qrInnerInsetMm} {layout.qrFrame.y +
			layout.qrInnerInsetMm}) scale({qrScale})"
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
			fill={ROUTE_SIGN_COLORS.inkSecondary.hex}
			font-family="var(--font-sans)"
			font-weight="500"
			font-size={captionLine2FontMm}
		>
			{captionLines[1]}
		</text>
	{/if}
</svg>

<style>
	.route-sign-svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
