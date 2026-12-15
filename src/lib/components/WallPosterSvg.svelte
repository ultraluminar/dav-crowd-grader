<script lang="ts">
	import { OFFICIAL_DAV_LOGO } from '#lib/shared/dav-logo.js';
	import { formatTagDisplayNumber, type QrSvgData } from '#lib/shared/qr.js';
	import {
		buildBottomRoundedRectPath,
		buildRoundedRectPath,
		buildTopRoundedRectPath,
		DEFAULT_HOLD_CLEARANCE_MM,
		DEFAULT_ROUTE_SIGN_CAPTION,
		getFittedSubtitleFontSizePt,
		getFittedTextFontSizePt,
		getTagNumberBaselineY,
		getTagNumberFontSizePt,
		PT_TO_MM,
		splitSignCaptionLines
	} from '#lib/shared/route-sign.js';
	import {
		A4_HEIGHT_MM,
		A4_WIDTH_MM,
		buildWallPosterCopy,
		computeWallPosterLayout,
		DEFAULT_POSTER_SAMPLE_TAG_ID,
		estimateTextWidthMm,
		fitMonoDisplayText,
		formatPosterDisplayUrl,
		parseRichSegments,
		WALL_POSTER_COLORS,
		WALL_POSTER_MEDIAN_SAMPLES,
		wrapRichLines
	} from '#lib/shared/wall-poster.js';

	interface Props {
		baseUrl: string;
		homeQrSvg: QrSvgData;
		routeQrSvg: QrSvgData;
		sectionSubtitle: string;
		sampleTagId?: number;
		caption?: string;
		holdClearanceMm?: number;
		memberIdDigits?: number;
		sessionTtlDays?: number;
		minConfidenceVotes?: number;
	}

	let {
		baseUrl,
		homeQrSvg,
		routeQrSvg,
		sectionSubtitle,
		sampleTagId = DEFAULT_POSTER_SAMPLE_TAG_ID,
		caption = DEFAULT_ROUTE_SIGN_CAPTION,
		holdClearanceMm = DEFAULT_HOLD_CLEARANCE_MM,
		memberIdDigits = 6,
		sessionTtlDays = 180,
		minConfidenceVotes = 3
	}: Props = $props();

	const C = WALL_POSTER_COLORS;

	const layout = $derived(computeWallPosterLayout(holdClearanceMm));
	const copy = $derived(
		buildWallPosterCopy({
			sampleTagId,
			memberIdDigits,
			sessionTtlDays,
			minConfidenceVotes
		})
	);

	const cleanSubtitle = $derived(sectionSubtitle.trim());
	const displayNumber = $derived(formatTagDisplayNumber(sampleTagId));
	const displayHost = $derived(formatPosterDisplayUrl(baseUrl));

	// Header DAV logo transform + subtitle sizing
	const headerDavScale = $derived(layout.davLogoBox.w / OFFICIAL_DAV_LOGO.cropWidth);
	const headerDavTx = $derived(layout.davLogoBox.x - OFFICIAL_DAV_LOGO.cropX * headerDavScale);
	const headerDavTy = $derived(layout.davLogoBox.y - OFFICIAL_DAV_LOGO.cropY * headerDavScale);
	const headerSubtitleFontMm = $derived(
		getFittedSubtitleFontSizePt(
			cleanSubtitle,
			layout.davSubtitleMaxWidthMm,
			layout.davSubtitleBaseFontPt
		) * PT_TO_MM
	);

	// Miniature A6 route sign helpers
	const s = $derived(layout.signScale);
	const sl = $derived(layout.signLayout);
	const tx = (x: number) => layout.signOriginX + x * s;
	const ty = (y: number) => layout.signOriginY + y * s;
	const ts = (v: number) => v * s;

	const miniDavScale = $derived((sl.davLogoBox.w * s) / OFFICIAL_DAV_LOGO.cropWidth);
	const miniDavTx = $derived(tx(sl.davLogoBox.x) - OFFICIAL_DAV_LOGO.cropX * miniDavScale);
	const miniDavTy = $derived(ty(sl.davLogoBox.y) - OFFICIAL_DAV_LOGO.cropY * miniDavScale);
	const miniSubtitleFontMm = $derived(
		getFittedSubtitleFontSizePt(
			cleanSubtitle,
			sl.davSubtitleMaxWidthMm * s,
			sl.davSubtitleBaseFontPt * s
		) * PT_TO_MM
	);

	const miniTagFontPt = $derived(getTagNumberFontSizePt(displayNumber) * s);
	const miniTagFontMm = $derived(miniTagFontPt * PT_TO_MM);
	const miniTagBaselineY = $derived(getTagNumberBaselineY(ty(sl.tagNumberCenterY), miniTagFontPt));

	const captionLines = $derived(splitSignCaptionLines(caption));
	const captionMaxWidthMm = $derived((sl.qrCard.w - 3.6) * s);
	const captionLine1FontMm = $derived(
		getFittedTextFontSizePt(captionLines[0] ?? '', captionMaxWidthMm, 8.4 * s, 4.0, 0.215) *
			PT_TO_MM
	);
	const captionLine2FontMm = $derived(
		getFittedTextFontSizePt(captionLines[1] ?? '', captionMaxWidthMm, 8.4 * s, 4.0, 0.215) *
			PT_TO_MM
	);

	const routeQrScale = $derived((sl.qrDrawRect.w * s) / routeQrSvg.viewBoxSize);
	const homeQrScale = $derived(layout.startQrDrawRect.w / homeQrSvg.viewBoxSize);

	const fittedDisplayHost = $derived(
		fitMonoDisplayText(displayHost, layout.startQrCardBox.w - 2.4, 5.7, 3.8)
	);
	const displayHostFontMm = $derived(fittedDisplayHost.fontSizePt * PT_TO_MM);

	// Wrapped pure-SVG lines for rich body copy
	const leadSegments = $derived(parseRichSegments(copy.leadLine));
	const calloutBodyLines = $derived(
		copy.callouts.map((c) => wrapRichLines(c.body, layout.calloutTextWidthMm, 10.5))
	);
	const stepBodyLines = $derived(
		copy.steps.map((st) => wrapRichLines(st.body, layout.cardWidthMm - 7.6, 9.2))
	);
	const medianIntroSegments = $derived(parseRichSegments(copy.medianIntro));
	const medianFooter1Segments = $derived(parseRichSegments(copy.medianFooterLine1));
	const medianFooter2Segments = $derived(
		copy.medianFooterLine2 ? parseRichSegments(copy.medianFooterLine2) : null
	);
	const privacyBullet1Lines = $derived(
		wrapRichLines(copy.privacyBullet1, layout.privacyTextWidthMm - 3.8, 8.1)
	);
	const privacyBullet2Lines = $derived(
		wrapRichLines(copy.privacyBullet2, layout.privacyTextWidthMm - 3.8, 8.1)
	);
	const privacyBullet1Y = $derived(layout.privacyCardBox.y + 15.2);
	const privacyBullet2Y = $derived(privacyBullet1Y + privacyBullet1Lines.length * 3.65 + 2.4);

	function estimatePillWidthMm(text: string, fontSizePt: number, padXMm: number): number {
		return estimateTextWidthMm(text, fontSizePt, true) + padXMm * 2;
	}

	const stepsPillWidthMm = $derived(estimatePillWidthMm(copy.stepsPill, 8.0, 2.6));
	const stepsPillX = $derived(layout.marginXMm + layout.contentWidthMm - stepsPillWidthMm);
	const badgeR = $derived(layout.calloutBadgeRadiusMm);
	const badgeEndX = $derived(layout.calloutX + badgeR);
	const mc = $derived(layout.medianCardBox);
	const mg = $derived(layout.medianGraphicBox);
	const pc = $derived(layout.privacyCardBox);
	const sq = $derived(layout.startQrCardBox);
</script>

<svg
	class="wall-poster-svg"
	viewBox="0 0 {A4_WIDTH_MM} {A4_HEIGHT_MM}"
	xmlns="http://www.w3.org/2000/svg"
	role="img"
	aria-label="DIN A4 Aushang – Anleitung für Routenschilder"
>
	<!-- Pure white DIN A4 canvas -->
	<rect width={A4_WIDTH_MM} height={A4_HEIGHT_MM} fill={C.white.hex} />

	<!-- =================================================================== -->
	<!-- BAND 1: HEADER                                                      -->
	<!-- =================================================================== -->
	<g
		role="img"
		aria-label="Deutscher Alpenverein"
		transform="translate({headerDavTx} {headerDavTy}) scale({headerDavScale})"
	>
		<title>Deutscher Alpenverein</title>
		<path d={OFFICIAL_DAV_LOGO.emblemPath} fill={C.davGreen.hex} />
		<path d={OFFICIAL_DAV_LOGO.wordmarkPath} fill={C.black.hex} />
	</g>

	{#if cleanSubtitle}
		<text
			x={layout.davSubtitlePos.x}
			y={layout.davSubtitlePos.y}
			fill={C.black.hex}
			font-family="'DAV Section Sans', 'Fira Sans Condensed', var(--font-sans)"
			font-weight="400"
			font-size={headerSubtitleFontMm}
		>
			{cleanSubtitle}
		</text>
	{/if}

	<text
		x={layout.headlineX}
		y={layout.headlineLine1Y}
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="800"
		font-size={layout.headlineFontPt * PT_TO_MM}
	>
		{copy.headlineLine1}
	</text>
	<text
		x={layout.headlineX}
		y={layout.headlineLine2Y}
		fill={C.forest.hex}
		font-family="var(--font-sans)"
		font-weight="800"
		font-size={layout.headlineFontPt * PT_TO_MM}
	>
		{copy.headlineLine2}
	</text>

	<line
		x1={layout.marginXMm}
		y1={layout.dividerY}
		x2={layout.dividerGreenEndX}
		y2={layout.dividerY}
		stroke={C.davGreen.hex}
		stroke-width="1.15"
	/>
	<line
		x1={layout.dividerGreenEndX}
		y1={layout.dividerY}
		x2={layout.dividerEndX}
		y2={layout.dividerY}
		stroke={C.dividerMuted.hex}
		stroke-width="0.45"
	/>

	<text
		x={layout.marginXMm}
		y={layout.leadLineY}
		fill={C.inkBody.hex}
		font-family="var(--font-sans)"
		font-size={10.8 * PT_TO_MM}
	>
		{#each leadSegments as seg, i (i)}
			<tspan
				font-weight={seg.bold ? '700' : '500'}
				fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
			>
				{seg.text}
			</tspan>
		{/each}
	</text>

	<!-- =================================================================== -->
	<!-- BAND 2: HERO ANATOMY — ANNOTATED MINIATURE A6 ROUTE SIGN            -->
	<!-- =================================================================== -->
	<path
		d={buildRoundedRectPath(
			layout.heroBox.x,
			layout.heroBox.y,
			layout.heroBox.w,
			layout.heroBox.h,
			layout.heroBox.rx ?? 4.0
		)}
		fill={C.panelBg.hex}
		stroke={C.borderLight.hex}
		stroke-width="0.45"
	/>

	<!-- Miniature A6 route sign drop shadow + sheet -->
	<path
		d={buildRoundedRectPath(
			layout.signOriginX + 1.4,
			layout.signOriginY + 1.6,
			layout.signWidthMm,
			layout.signHeightMm,
			2.2
		)}
		fill={C.shadowSoft.hex}
	/>
	<path
		d={buildRoundedRectPath(
			layout.signOriginX,
			layout.signOriginY,
			layout.signWidthMm,
			layout.signHeightMm,
			2.0
		)}
		fill={C.white.hex}
		stroke={C.borderMid.hex}
		stroke-width="0.38"
	/>

	<!-- Miniature sign: DAV logo + section subtitle -->
	<g transform="translate({miniDavTx} {miniDavTy}) scale({miniDavScale})" aria-hidden="true">
		<path d={OFFICIAL_DAV_LOGO.emblemPath} fill={C.davGreen.hex} />
		<path d={OFFICIAL_DAV_LOGO.wordmarkPath} fill={C.black.hex} />
	</g>
	{#if cleanSubtitle}
		<text
			x={tx(sl.davSubtitlePos.x)}
			y={ty(sl.davSubtitlePos.y)}
			fill={C.black.hex}
			font-family="'DAV Section Sans', 'Fira Sans Condensed', var(--font-sans)"
			font-weight="400"
			font-size={miniSubtitleFontMm}
		>
			{cleanSubtitle}
		</text>
	{/if}

	<!-- Miniature sign: giant naked route number -->
	<text
		x={tx(sl.tagNumberRightX)}
		y={miniTagBaselineY}
		text-anchor="end"
		fill={C.inkPrimary.hex}
		font-family="var(--font-mono)"
		font-weight="800"
		font-size={miniTagFontMm}
	>
		{displayNumber}
	</text>

	<!-- Miniature sign: two-tone divider -->
	<line
		x1={tx(sl.marginXMm)}
		y1={ty(sl.dividerY)}
		x2={tx(sl.dividerGreenEndX)}
		y2={ty(sl.dividerY)}
		stroke={C.davGreen.hex}
		stroke-width={ts(0.85)}
	/>
	<line
		x1={tx(sl.dividerGreenEndX)}
		y1={ty(sl.dividerY)}
		x2={tx(sl.dividerEndX)}
		y2={ty(sl.dividerY)}
		stroke={C.dividerMuted.hex}
		stroke-width={ts(0.4)}
	/>

	<!-- Miniature sign: Einstieg box -->
	<path
		d={buildRoundedRectPath(
			tx(sl.einstiegBox.x),
			ty(sl.einstiegBox.y),
			ts(sl.einstiegBox.w),
			ts(sl.einstiegBox.h),
			ts(sl.einstiegBox.rx ?? 2.4)
		)}
		fill={C.white.hex}
		stroke={C.fieldBorder.hex}
		stroke-width={ts(0.5)}
	/>
	<path
		d={buildRoundedRectPath(
			tx(sl.einstiegAccent.x),
			ty(sl.einstiegAccent.y),
			ts(sl.einstiegAccent.w),
			ts(sl.einstiegAccent.h),
			ts(sl.einstiegAccent.rx ?? 0.62)
		)}
		fill={C.davGreen.hex}
	/>
	<text
		x={tx(sl.einstiegLabelPos.x)}
		y={ty(sl.einstiegLabelPos.y)}
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.8 * s * PT_TO_MM}
	>
		EINSTIEG
	</text>

	<!-- Miniature sign: Schrauber box -->
	<path
		d={buildRoundedRectPath(
			tx(sl.schrauberBox.x),
			ty(sl.schrauberBox.y),
			ts(sl.schrauberBox.w),
			ts(sl.schrauberBox.h),
			ts(sl.schrauberBox.rx ?? 2.4)
		)}
		fill={C.white.hex}
		stroke={C.fieldBorder.hex}
		stroke-width={ts(0.5)}
	/>
	<path
		d={buildRoundedRectPath(
			tx(sl.schrauberAccent.x),
			ty(sl.schrauberAccent.y),
			ts(sl.schrauberAccent.w),
			ts(sl.schrauberAccent.h),
			ts(sl.schrauberAccent.rx ?? 0.62)
		)}
		fill={C.davGreen.hex}
	/>
	<text
		x={tx(sl.schrauberLabelPos.x)}
		y={ty(sl.schrauberLabelPos.y)}
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.8 * s * PT_TO_MM}
	>
		SCHRAUBER
	</text>

	<!-- Miniature sign: Schwierigkeit (UIAA) box -->
	<path
		d={buildRoundedRectPath(
			tx(sl.schwierigkeitBox.x),
			ty(sl.schwierigkeitBox.y),
			ts(sl.schwierigkeitBox.w),
			ts(sl.schwierigkeitBox.h),
			ts(sl.schwierigkeitBox.rx ?? 2.6)
		)}
		fill={C.white.hex}
		stroke={C.forest.hex}
		stroke-width={ts(0.5)}
	/>
	<path
		d={buildRoundedRectPath(
			tx(sl.schwierigkeitAccent.x),
			ty(sl.schwierigkeitAccent.y),
			ts(sl.schwierigkeitAccent.w),
			ts(sl.schwierigkeitAccent.h),
			ts(sl.schwierigkeitAccent.rx ?? 0.62)
		)}
		fill={C.forest.hex}
	/>
	<text
		x={tx(sl.schwierigkeitLabelPos.x)}
		y={ty(sl.schwierigkeitLabelPos.y)}
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.8 * s * PT_TO_MM}
	>
		SCHWIERIGKEIT (UIAA)
	</text>

	<!-- Realistic large vector Edding samples ("4", "Lena", "6+") -->
	<g
		transform="translate({layout.eddingEinstieg.x} {layout.eddingEinstieg.y}) scale({layout
			.eddingEinstieg.scale})"
		aria-hidden="true"
	>
		<path d={layout.eddingEinstieg.artwork.path} fill={C.eddingGreen.hex} />
	</g>
	<g
		transform="translate({layout.eddingSchrauber.x} {layout.eddingSchrauber.y}) scale({layout
			.eddingSchrauber.scale})"
		aria-hidden="true"
	>
		<path d={layout.eddingSchrauber.artwork.path} fill={C.eddingInk.hex} />
	</g>
	<g
		transform="translate({layout.eddingSchwierigkeit.x} {layout.eddingSchwierigkeit
			.y}) scale({layout.eddingSchwierigkeit.scale})"
		aria-hidden="true"
	>
		<path d={layout.eddingSchwierigkeit.artwork.path} fill={C.eddingInk.hex} />
	</g>

	<!-- Miniature sign: unified QR Card -->
	<path
		d={buildTopRoundedRectPath(
			tx(sl.qrCard.x),
			ty(sl.qrCard.y),
			ts(sl.qrCard.w),
			ts(sl.qrSplitY - sl.qrCard.y),
			ts(sl.qrCard.rx ?? 2.6)
		)}
		fill={C.white.hex}
	/>
	<path
		d={buildBottomRoundedRectPath(
			tx(sl.qrCard.x),
			ty(sl.qrSplitY),
			ts(sl.qrCard.w),
			ts(sl.qrCard.y + sl.qrCard.h - sl.qrSplitY),
			ts(sl.qrCard.rx ?? 2.6)
		)}
		fill={C.qrFooterFill.hex}
	/>
	<line
		x1={tx(sl.qrCard.x)}
		y1={ty(sl.qrSplitY)}
		x2={tx(sl.qrCard.x + sl.qrCard.w)}
		y2={ty(sl.qrSplitY)}
		stroke={C.borderMid.hex}
		stroke-width={ts(0.45)}
	/>
	<path
		d={buildRoundedRectPath(
			tx(sl.qrCard.x),
			ty(sl.qrCard.y),
			ts(sl.qrCard.w),
			ts(sl.qrCard.h),
			ts(sl.qrCard.rx ?? 2.6)
		)}
		fill="none"
		stroke={C.borderMid.hex}
		stroke-width={ts(0.5)}
	/>

	<g
		class="poster-route-qr"
		transform="translate({tx(sl.qrDrawRect.x)} {ty(sl.qrDrawRect.y)}) scale({routeQrScale})"
		shape-rendering="crispEdges"
	>
		<rect width={routeQrSvg.viewBoxSize} height={routeQrSvg.viewBoxSize} fill={C.white.hex} />
		<path d={routeQrSvg.pathData} fill={C.black.hex} />
	</g>

	{#if captionLines.length === 1}
		<text
			x={tx(sl.qrCaptionCenterX)}
			y={ty(sl.qrCaptionSingleY)}
			text-anchor="middle"
			fill={C.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="700"
			font-size={captionLine1FontMm}
		>
			{captionLines[0]}
		</text>
	{:else if captionLines.length >= 2}
		<text
			x={tx(sl.qrCaptionCenterX)}
			y={ty(sl.qrCaptionLine1Y)}
			text-anchor="middle"
			fill={C.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="700"
			font-size={captionLine1FontMm}
		>
			{captionLines[0]}
		</text>
		<text
			x={tx(sl.qrCaptionCenterX)}
			y={ty(sl.qrCaptionLine2Y)}
			text-anchor="middle"
			fill={C.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="700"
			font-size={captionLine2FontMm}
		>
			{captionLines[1]}
		</text>
	{/if}

	<!-- Stylized climbing hold overlapping top blank clearance -->
	<g aria-hidden="true">
		<path
			d={layout.climbingHold.bodyPath}
			transform="translate({layout.climbingHold.shadowOffsetX} {layout.climbingHold.shadowOffsetY})"
			fill={C.shadowSoft.hex}
			opacity="0.9"
		/>
		<path d={layout.climbingHold.bodyPath} fill={C.holdRed.hex} />
		<path
			d={layout.climbingHold.ridgePath}
			fill="none"
			stroke={C.holdHighlight.hex}
			stroke-width="1.35"
			stroke-linecap="round"
		/>
		<circle
			cx={layout.climbingHold.mainBolt.x}
			cy={layout.climbingHold.mainBolt.y}
			r={layout.climbingHold.mainBoltOuterR}
			fill={C.holdBoltDark.hex}
		/>
		<circle
			cx={layout.climbingHold.mainBolt.x}
			cy={layout.climbingHold.mainBolt.y}
			r={layout.climbingHold.mainBoltMidR}
			fill={C.holdBoltSteel.hex}
		/>
		<circle
			cx={layout.climbingHold.mainBolt.x}
			cy={layout.climbingHold.mainBolt.y}
			r={layout.climbingHold.mainBoltInnerR}
			fill={C.holdBoltDark.hex}
		/>
		<circle
			cx={layout.climbingHold.screw.x}
			cy={layout.climbingHold.screw.y}
			r={layout.climbingHold.screwOuterR}
			fill={C.holdBoltSteel.hex}
		/>
		<circle
			cx={layout.climbingHold.screw.x}
			cy={layout.climbingHold.screw.y}
			r={layout.climbingHold.screwInnerR}
			fill={C.holdBoltDark.hex}
		/>
	</g>

	<!-- Pointer lines from miniature sign to the 4 callouts -->
	<g fill="none" stroke-width="0.7" stroke-linejoin="round" stroke-linecap="round">
		<polyline
			points="{layout.tagNumberAnchor.x},{layout.tagNumberAnchor.y} {layout.pointerMidXs[0]},{layout
				.tagNumberAnchor.y} {layout.pointerMidXs[0]},{layout.calloutYTops[0] +
				badgeR} {badgeEndX},{layout.calloutYTops[0] + badgeR}"
			stroke={C.davGreen.hex}
		/>
		<polyline
			points="{layout.middleRowAnchor.x},{layout.middleRowAnchor.y} {layout.pointerMidXs[1]},{layout
				.middleRowAnchor.y} {layout.pointerMidXs[1]},{layout.calloutYTops[1] +
				badgeR} {badgeEndX},{layout.calloutYTops[1] + badgeR}"
			stroke={C.davGreen.hex}
		/>
		<polyline
			points="{layout.qrCardAnchor.x},{layout.qrCardAnchor.y} {layout.pointerMidXs[2]},{layout
				.qrCardAnchor.y} {layout.pointerMidXs[2]},{layout.calloutYTops[2] +
				badgeR} {badgeEndX},{layout.calloutYTops[2] + badgeR}"
			stroke={C.davGreen.hex}
		/>
		<polyline
			points="{layout.schwierigkeitBottomAnchor.x},{layout.schwierigkeitBottomAnchor.y} {layout
				.schwierigkeitBottomAnchor.x},{layout.schwierigkeitDropY} {layout
				.pointerMidXs[3]},{layout.schwierigkeitDropY} {layout.pointerMidXs[3]},{layout
				.calloutYTops[3] + badgeR} {badgeEndX},{layout.calloutYTops[3] + badgeR}"
			stroke={C.forest.hex}
		/>
	</g>
	<circle
		cx={layout.tagNumberAnchor.x}
		cy={layout.tagNumberAnchor.y}
		r="1.5"
		fill={C.davGreen.hex}
	/>
	<circle
		cx={layout.middleRowAnchor.x}
		cy={layout.middleRowAnchor.y}
		r="1.5"
		fill={C.davGreen.hex}
	/>
	<circle cx={layout.qrCardAnchor.x} cy={layout.qrCardAnchor.y} r="1.5" fill={C.davGreen.hex} />
	<circle
		cx={layout.schwierigkeitBottomAnchor.x}
		cy={layout.schwierigkeitBottomAnchor.y}
		r="1.5"
		fill={C.forest.hex}
	/>

	<!-- 4 Numbered Callouts -->
	{#each copy.callouts as callout, idx (callout.num)}
		{@const yTop = layout.calloutYTops[idx]}
		{@const badgeFill = callout.accent === 'forest' ? C.forest.hex : C.davGreen.hex}
		{@const numFontMm = badgeR * 2 * 0.56}
		<circle cx={badgeEndX} cy={yTop + badgeR} r={badgeR} fill={badgeFill} />
		<text
			x={badgeEndX}
			y={yTop + badgeR + numFontMm * 0.36 - 0.08}
			text-anchor="middle"
			fill={C.white.hex}
			font-family="var(--font-sans)"
			font-weight="800"
			font-size={numFontMm}
		>
			{callout.num}
		</text>
		<text
			x={layout.calloutTextX}
			y={yTop + 5.2}
			fill={C.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="800"
			font-size={13.0 * PT_TO_MM}
		>
			{callout.title}
		</text>
		{#each calloutBodyLines[idx] as line, lineIdx (lineIdx)}
			<text
				x={layout.calloutTextX}
				y={yTop + 10.9 + lineIdx * 4.7}
				fill={C.inkBody.hex}
				font-family="var(--font-sans)"
				font-size={10.5 * PT_TO_MM}
			>
				{#each line as seg, segIdx (segIdx)}
					<tspan
						font-weight={seg.bold ? '700' : '500'}
						fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
					>
						{seg.text}
					</tspan>
				{/each}
			</text>
		{/each}
	{/each}

	<!-- =================================================================== -->
	<!-- BAND 3: "IN 3 SCHRITTEN MITBEWERTEN"                                -->
	<!-- =================================================================== -->
	<path
		d={buildRoundedRectPath(layout.marginXMm, layout.stepsTitleY - 4.2, 1.8, 5.2, 0.9)}
		fill={C.davGreen.hex}
	/>
	<text
		x={layout.marginXMm + 4.0}
		y={layout.stepsTitleY}
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="800"
		font-size={14.0 * PT_TO_MM}
	>
		{copy.stepsHeading}
	</text>

	<path
		d={buildRoundedRectPath(stepsPillX, layout.stepsTitleY - 4.4, stepsPillWidthMm, 5.4, 2.7)}
		fill={C.pillBg.hex}
	/>
	<text
		x={stepsPillX + stepsPillWidthMm / 2}
		y={layout.stepsTitleY - 4.4 + 2.7 + 8.0 * PT_TO_MM * 0.35 - 0.12}
		text-anchor="middle"
		fill={C.forest.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={8.0 * PT_TO_MM}
	>
		{copy.stepsPill}
	</text>

	{#each copy.steps as step, idx (step.num)}
		{@const cx = layout.marginXMm + idx * (layout.cardWidthMm + layout.cardGapMm)}
		{@const stepPillW = estimatePillWidthMm(step.badge, 7.8, 2.4)}
		{@const stepBadgeR = 3.2}
		{@const stepNumMm = stepBadgeR * 2 * 0.56}
		<path
			d={buildRoundedRectPath(cx, layout.cardsY, layout.cardWidthMm, layout.cardsHeightMm, 3.2)}
			fill={C.white.hex}
			stroke={C.borderLight.hex}
			stroke-width="0.48"
		/>
		<circle cx={cx + 6.8} cy={layout.cardsY + 7.4} r={stepBadgeR} fill={C.forest.hex} />
		<text
			x={cx + 6.8}
			y={layout.cardsY + 7.4 + stepNumMm * 0.36 - 0.08}
			text-anchor="middle"
			fill={C.white.hex}
			font-family="var(--font-sans)"
			font-weight="800"
			font-size={stepNumMm}
		>
			{step.num}
		</text>
		<text
			x={cx + 11.8}
			y={layout.cardsY + 8.7}
			fill={C.inkPrimary.hex}
			font-family="var(--font-sans)"
			font-weight="800"
			font-size={10.9 * PT_TO_MM}
		>
			{step.title}
		</text>

		<path
			d={buildRoundedRectPath(cx + 3.8, layout.cardsY + 12.6, stepPillW, 5.0, 2.5)}
			fill={C.pillBg.hex}
		/>
		<text
			x={cx + 3.8 + stepPillW / 2}
			y={layout.cardsY + 12.6 + 2.5 + 7.8 * PT_TO_MM * 0.35 - 0.12}
			text-anchor="middle"
			fill={C.forest.hex}
			font-family="var(--font-sans)"
			font-weight="700"
			font-size={7.8 * PT_TO_MM}
		>
			{step.badge}
		</text>

		{#each stepBodyLines[idx] as line, lineIdx (lineIdx)}
			<text
				x={cx + 3.8}
				y={layout.cardsY + 22.8 + lineIdx * 4.3}
				fill={C.inkBody.hex}
				font-family="var(--font-sans)"
				font-size={9.2 * PT_TO_MM}
			>
				{#each line as seg, segIdx (segIdx)}
					<tspan
						font-weight={seg.bold ? '700' : '500'}
						fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
					>
						{seg.text}
					</tspan>
				{/each}
			</text>
		{/each}
	{/each}

	<!-- =================================================================== -->
	<!-- BAND 4: BOTTOM STRIP — MEDIAN + PRIVACY & START QR                  -->
	<!-- =================================================================== -->
	<path
		d={buildRoundedRectPath(mc.x, mc.y, mc.w, mc.h, mc.rx ?? 3.4)}
		fill={C.white.hex}
		stroke={C.borderLight.hex}
		stroke-width="0.48"
	/>
	<path d={buildRoundedRectPath(mc.x + 4.0, mc.y + 4.4, 1.5, 4.6, 0.75)} fill={C.forest.hex} />
	<text
		x={mc.x + 7.2}
		y={mc.y + 8.1}
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="800"
		font-size={11.4 * PT_TO_MM}
	>
		{copy.medianHeading}
	</text>
	<text
		x={mc.x + 4.0}
		y={mc.y + 13.5}
		fill={C.inkBody.hex}
		font-family="var(--font-sans)"
		font-size={8.6 * PT_TO_MM}
	>
		{#each medianIntroSegments as seg, i (i)}
			<tspan
				font-weight={seg.bold ? '700' : '500'}
				fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
			>
				{seg.text}
			</tspan>
		{/each}
	</text>

	<path
		d={buildRoundedRectPath(mg.x, mg.y, mg.w, mg.h, mg.rx ?? 2.4)}
		fill={C.panelBg.hex}
		stroke={C.borderLight.hex}
		stroke-width="0.32"
	/>
	<text
		x={mg.x + 3.0}
		y={mg.y + 4.1}
		fill={C.inkMuted.hex}
		font-family="var(--font-sans)"
		font-weight="500"
		font-size={7.2 * PT_TO_MM}
	>
		leichter
	</text>
	<text
		x={mg.x + mg.w / 2}
		y={mg.y + 4.1}
		text-anchor="middle"
		fill={C.inkBody.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={7.4 * PT_TO_MM}
	>
		5 Bewertungen sortiert
	</text>
	<text
		x={mg.x + mg.w - 3.0}
		y={mg.y + 4.1}
		text-anchor="end"
		fill={C.inkMuted.hex}
		font-family="var(--font-sans)"
		font-weight="500"
		font-size={7.2 * PT_TO_MM}
	>
		schwerer
	</text>

	<line
		x1={mg.x + 10}
		y1={layout.medianTileCenterY}
		x2={mg.x + mg.w - 10}
		y2={layout.medianTileCenterY}
		stroke={C.borderMid.hex}
		stroke-width="0.45"
		stroke-dasharray="2 2"
	/>

	{#each WALL_POSTER_MEDIAN_SAMPLES as sample, i (sample.label)}
		{@const gx = layout.medianTilesStartX + i * (layout.medianTileWidthMm + layout.medianTileGapMm)}
		{@const isMed = sample.kind === 'median'}
		{@const isOut = sample.kind === 'outlier'}
		{@const tileH = isMed ? 11.8 : 9.8}
		{@const gy = layout.medianTileCenterY - tileH / 2}
		{@const fontSizePt = isMed ? 12.0 : 10.4}
		<path
			d={buildRoundedRectPath(gx, gy, layout.medianTileWidthMm, tileH, 2.2)}
			fill={isMed ? C.forest.hex : isOut ? C.amberFill.hex : C.white.hex}
			stroke={isMed ? 'none' : isOut ? C.amberBorder.hex : C.borderMid.hex}
			stroke-width={isMed ? 0 : 0.45}
			stroke-dasharray={isOut ? '2 1.4' : undefined}
		/>
		<text
			x={gx + layout.medianTileWidthMm / 2}
			y={layout.medianTileCenterY + fontSizePt * PT_TO_MM * 0.36 - 0.1}
			text-anchor="middle"
			fill={isMed ? C.white.hex : isOut ? C.amberText.hex : C.inkPrimary.hex}
			font-family="var(--font-mono)"
			font-weight="800"
			font-size={fontSizePt * PT_TO_MM}
		>
			{sample.label}
		</text>

		{#if isMed}
			{@const medPillW = 24.4}
			<path
				d={buildRoundedRectPath(
					gx + layout.medianTileWidthMm / 2 - medPillW / 2,
					mg.y + 19.9,
					medPillW,
					4.8,
					2.4
				)}
				fill={C.davGreen.hex}
			/>
			<text
				x={gx + layout.medianTileWidthMm / 2}
				y={mg.y + 23.15}
				text-anchor="middle"
				fill={C.white.hex}
				font-family="var(--font-sans)"
				font-weight="700"
				font-size={7.2 * PT_TO_MM}
			>
				Mitte = Median
			</text>
		{:else if isOut}
			<text
				x={mg.x + mg.w - 3.0}
				y={mg.y + 23.1}
				text-anchor="end"
				fill={C.amberText.hex}
				font-family="var(--font-sans)"
				font-weight="700"
				font-size={6.9 * PT_TO_MM}
			>
				Ausreißer stört nicht
			</text>
		{/if}
	{/each}

	<!-- Two explicit lines below Median graphic: one sentence per line -->
	<text
		x={mc.x + 4.0}
		y={mc.y + 47.4}
		fill={C.inkBody.hex}
		font-family="var(--font-sans)"
		font-size={8.3 * PT_TO_MM}
	>
		{#each medianFooter1Segments as seg, i (i)}
			<tspan
				font-weight={seg.bold ? '700' : '500'}
				fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
			>
				{seg.text}
			</tspan>
		{/each}
	</text>
	{#if medianFooter2Segments}
		<text
			x={mc.x + 4.0}
			y={mc.y + 51.3}
			fill={C.inkBody.hex}
			font-family="var(--font-sans)"
			font-size={8.3 * PT_TO_MM}
		>
			{#each medianFooter2Segments as seg, i (i)}
				<tspan
					font-weight={seg.bold ? '700' : '500'}
					fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
				>
					{seg.text}
				</tspan>
			{/each}
		</text>
	{/if}

	<!-- Right Card: Datenschutz & Direkt-Start -->
	<path
		d={buildRoundedRectPath(pc.x, pc.y, pc.w, pc.h, pc.rx ?? 3.4)}
		fill={C.qrFooterFill.hex}
		stroke={C.borderMid.hex}
		stroke-width="0.48"
	/>
	<path d={buildRoundedRectPath(pc.x + 4.0, pc.y + 4.4, 1.5, 4.6, 0.75)} fill={C.davGreen.hex} />
	<text
		x={pc.x + 7.2}
		y={pc.y + 8.1}
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="800"
		font-size={11.0 * PT_TO_MM}
	>
		{copy.privacyHeading}
	</text>

	<circle
		cx={layout.privacyTextX + 1.2}
		cy={privacyBullet1Y - 0.9}
		r="1.15"
		fill={C.davGreen.hex}
	/>
	{#each privacyBullet1Lines as line, lineIdx (lineIdx)}
		<text
			x={layout.privacyTextX + 3.8}
			y={privacyBullet1Y + lineIdx * 3.65}
			fill={C.inkBody.hex}
			font-family="var(--font-sans)"
			font-size={8.1 * PT_TO_MM}
		>
			{#each line as seg, segIdx (segIdx)}
				<tspan
					font-weight={seg.bold ? '700' : '500'}
					fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
				>
					{seg.text}
				</tspan>
			{/each}
		</text>
	{/each}

	<circle
		cx={layout.privacyTextX + 1.2}
		cy={privacyBullet2Y - 0.9}
		r="1.15"
		fill={C.davGreen.hex}
	/>
	{#each privacyBullet2Lines as line, lineIdx (lineIdx)}
		<text
			x={layout.privacyTextX + 3.8}
			y={privacyBullet2Y + lineIdx * 3.65}
			fill={C.inkBody.hex}
			font-family="var(--font-sans)"
			font-size={8.1 * PT_TO_MM}
		>
			{#each line as seg, segIdx (segIdx)}
				<tspan
					font-weight={seg.bold ? '700' : '500'}
					fill={seg.bold ? C.inkPrimary.hex : C.inkBody.hex}
				>
					{seg.text}
				</tspan>
			{/each}
		</text>
	{/each}

	<!-- Startseite QR card -->
	<path
		d={buildRoundedRectPath(sq.x, sq.y, sq.w, sq.h, sq.rx ?? 2.4)}
		fill={C.white.hex}
		stroke={C.borderMid.hex}
		stroke-width="0.4"
	/>
	<g
		class="poster-home-qr"
		transform="translate({layout.startQrDrawRect.x} {layout.startQrDrawRect
			.y}) scale({homeQrScale})"
		shape-rendering="crispEdges"
	>
		<rect width={homeQrSvg.viewBoxSize} height={homeQrSvg.viewBoxSize} fill={C.white.hex} />
		<path d={homeQrSvg.pathData} fill={C.black.hex} />
	</g>
	<line
		x1={sq.x}
		y1={layout.startQrSplitY}
		x2={sq.x + sq.w}
		y2={layout.startQrSplitY}
		stroke={C.borderLight.hex}
		stroke-width="0.35"
	/>
	<text
		x={sq.x + sq.w / 2}
		y={sq.y + 31.2}
		text-anchor="middle"
		fill={C.inkPrimary.hex}
		font-family="var(--font-sans)"
		font-weight="700"
		font-size={7.5 * PT_TO_MM}
	>
		{copy.startQrLabel}
	</text>
	<text
		x={sq.x + sq.w / 2}
		y={sq.y + 35.6}
		text-anchor="middle"
		fill={C.forest.hex}
		font-family="var(--font-mono)"
		font-weight="800"
		font-size={displayHostFontMm}
	>
		{fittedDisplayHost.text}
	</text>
</svg>

<style>
	@font-face {
		font-family: 'DAV Section Sans';
		font-style: normal;
		font-weight: 400;
		font-display: block;
		src: url('../assets/fonts/FiraSansCondensed-Regular.ttf') format('truetype');
	}

	.wall-poster-svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
