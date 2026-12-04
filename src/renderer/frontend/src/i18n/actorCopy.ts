import type { AppLanguage } from './I18n';

const keys = ['events.EVENT_ACTOR_COPY_PROPERTIES', 'events.description.EVENT_ACTOR_COPY_PROPERTIES',
  'events.copyActor.source', 'events.copyActor.destination', 'events.copyActor.properties',
  'events.copyActor.position', 'events.copyActor.direction', 'events.copyActor.animation',
  'events.copyActor.transform', 'events.copyActor.priority', 'events.copyActor.visibility',
  'events.copyActor.palette', 'events.copyActor.blend', 'events.copyActor.help'];
const rows: Record<AppLanguage, string[]> = {
  en_US: [
    'Copy Actor Properties', 'Copies selected properties from one spawned actor or player to another at this moment.',
    'Source actor', 'Destination actor', 'Properties to copy', 'Position', 'Direction',
    'Animation state, clip, frame and speed', 'Rotation, scale and flips', 'Drawing priority', 'Visibility',
    'Palette colors and effects', 'Blend participation',
    'Both actors must be spawned. Copies current values; scripts, physics and the sprite asset stay with the destination. Animation requires matching state/clip IDs. Colors require matching palette formats and a free palette. Blend weights remain shared by the scene.',
  ],
  pt_BR: [
    'Copiar propriedades do ator', 'Copia as propriedades selecionadas de um ator ou player criado para outro neste momento.',
    'Ator de origem', 'Ator de destino', 'Propriedades para copiar', 'Posição', 'Direção',
    'Estado, clipe, frame e velocidade de animação', 'Rotação, escala e flips', 'Prioridade de desenho', 'Visibilidade',
    'Cores e efeitos da paleta', 'Participação no blend',
    'Os dois atores precisam estar criados. Copia os valores atuais; scripts, física e asset do sprite continuam sendo os do destino. A animação exige os mesmos IDs de estado/clipe. As cores exigem formatos de paleta iguais e uma paleta livre. Os pesos do blend continuam compartilhados pela cena.',
  ],
  es_ES: [
    'Copiar propiedades del actor', 'Copia las propiedades seleccionadas de un actor o jugador creado a otro en este momento.',
    'Actor de origen', 'Actor de destino', 'Propiedades para copiar', 'Posición', 'Dirección',
    'Estado, clip, fotograma y velocidad de animación', 'Rotación, escala y reflejos', 'Prioridad de dibujo', 'Visibilidad',
    'Colores y efectos de la paleta', 'Participación en la mezcla',
    'Ambos actores deben estar creados. Copia los valores actuales; los scripts, la física y el recurso del sprite siguen siendo los del destino. La animación requiere los mismos IDs de estado/clip. Los colores requieren formatos de paleta iguales y una paleta libre. Los pesos de mezcla siguen compartidos por la escena.',
  ],
  fr_FR: [
    'Copier les propriétés de l’acteur', 'Copie les propriétés sélectionnées d’un acteur ou joueur créé vers un autre à cet instant.',
    'Acteur source', 'Acteur de destination', 'Propriétés à copier', 'Position', 'Direction',
    'État, clip, image et vitesse d’animation', 'Rotation, échelle et retournements', 'Priorité d’affichage', 'Visibilité',
    'Couleurs et effets de palette', 'Participation au mélange',
    'Les deux acteurs doivent être créés. Copie les valeurs actuelles ; scripts, physique et ressource du sprite restent ceux de la destination. L’animation exige les mêmes IDs d’état/clip. Les couleurs exigent des formats de palette identiques et une palette libre. Les poids du mélange restent partagés par la scène.',
  ],
  ar_SA: [
    'نسخ خصائص الشخصية', 'ينسخ الخصائص المحددة من شخصية أو لاعب موجود إلى آخر في هذه اللحظة.',
    'الشخصية المصدر', 'الشخصية الوجهة', 'الخصائص المراد نسخها', 'الموضع', 'الاتجاه',
    'حالة الحركة ومقطعها وإطارها وسرعتها', 'الدوران والمقياس والانعكاس', 'أولوية الرسم', 'الظهور',
    'ألوان لوحة الألوان وتأثيراتها', 'المشاركة في المزج',
    'يجب أن تكون الشخصيتان موجودتين. ينسخ القيم الحالية مع إبقاء النصوص البرمجية والفيزياء ومورد الرسم للوجهة. تتطلب الحركة معرّفات حالة ومقطع متطابقة. تتطلب الألوان تنسيقات لوحة متطابقة ولوحة متاحة. تبقى أوزان المزج مشتركة في المشهد.',
  ],
};
export const actorCopyCatalogs = Object.fromEntries(Object.entries(rows).map(([language, values]) =>
  [language, Object.fromEntries(keys.map((key, index) => [key, values[index]]))])) as Record<AppLanguage, Record<string, string>>;

const categoryKeys = ['position', 'animation', 'transform', 'palette', 'effects', 'display'];
const propertyKeys = ['positionX', 'positionY', 'direction', 'animationState', 'animationClip', 'animationFrame', 'animationSpeed', 'animationPlayback', 'rotation', 'scale', 'shear', 'horizontalFlip', 'verticalFlip', 'paletteColors', 'paletteInverted', 'paletteGrayscale', 'paletteHue', 'paletteFade', 'paletteRotation', 'priority', 'visibility', 'blend'];
const selections: Record<AppLanguage, { categories: string[]; properties: string[]; help: string }> = {
  en_US: {
    categories: ['Position', 'Animation', 'Transformation', 'Palette', 'Effects', 'Display'],
    properties: ['Position X', 'Position Y', 'Direction', 'State', 'Clip', 'Frame', 'Speed', 'Playback (loop, pause, reverse)', 'Rotation', 'Scale', 'Shear', 'Horizontal flip', 'Vertical flip', 'Palette colors (including brightness)', 'Invert colors', 'Saturation', 'Hue', 'Tint color and intensity', 'Palette rotation', 'Drawing priority', 'Visibility', 'Blend participation'],
    help: 'Select a category or individual properties. Both actors must be spawned. Frame and speed can be copied without replacing the destination clip; the frame must exist in that clip. State/clip require matching IDs or clip keys. Colors require matching palette formats. Palette effects and transforms use independent snapshots and require available native resources. Scripts, physics and sprite assets stay with the destination. Blend weights remain shared by the scene.',
  },
  pt_BR: {
    categories: ['Posição', 'Animação', 'Transformação', 'Paleta', 'Efeitos', 'Exibição'],
    properties: ['Posição X', 'Posição Y', 'Direção', 'Estado', 'Clipe', 'Frame', 'Velocidade', 'Reprodução (loop, pausa, reverso)', 'Rotação', 'Escala', 'Inclinação', 'Flip horizontal', 'Flip vertical', 'Cores da paleta (incluindo brilho)', 'Inverter cores', 'Saturação', 'Matiz', 'Cor e intensidade da tonalização', 'Rotação da paleta', 'Prioridade de desenho', 'Visibilidade', 'Participação no blend'],
    help: 'Selecione uma categoria ou propriedades individuais. Os dois atores precisam estar criados. Frame e velocidade podem ser copiados sem substituir o clipe do destino; o frame precisa existir nesse clipe. Estado/clipe exigem IDs ou chaves de clipe correspondentes. As cores exigem formatos de paleta iguais. Efeitos da paleta e transformações usam cópias independentes e exigem recursos nativos disponíveis. Scripts, física e assets continuam sendo os do destino. Os pesos do blend continuam compartilhados pela cena.',
  },
  es_ES: {
    categories: ['Posición', 'Animación', 'Transformación', 'Paleta', 'Efectos', 'Visualización'],
    properties: ['Posición X', 'Posición Y', 'Dirección', 'Estado', 'Clip', 'Fotograma', 'Velocidad', 'Reproducción (bucle, pausa, reversa)', 'Rotación', 'Escala', 'Inclinación', 'Reflejo horizontal', 'Reflejo vertical', 'Colores de paleta (incluido brillo)', 'Invertir colores', 'Saturación', 'Matiz', 'Color e intensidad del tinte', 'Rotación de paleta', 'Prioridad de dibujo', 'Visibilidad', 'Participación en la mezcla'],
    help: 'Selecciona una categoría o propiedades individuales. Ambos actores deben estar creados. Puedes copiar fotograma y velocidad conservando el clip de destino; el fotograma debe existir en ese clip. Estado/clip requieren IDs o claves de clip correspondientes. Los colores requieren formatos de paleta iguales. Los efectos y transformaciones usan copias independientes y requieren recursos nativos disponibles. Scripts, física y recursos siguen siendo los del destino. Los pesos de mezcla siguen compartidos por la escena.',
  },
  fr_FR: {
    categories: ['Position', 'Animation', 'Transformation', 'Palette', 'Effets', 'Affichage'],
    properties: ['Position X', 'Position Y', 'Direction', 'État', 'Clip', 'Image', 'Vitesse', 'Lecture (boucle, pause, inverse)', 'Rotation', 'Échelle', 'Inclinaison', 'Retournement horizontal', 'Retournement vertical', 'Couleurs de palette (luminosité incluse)', 'Inverser les couleurs', 'Saturation', 'Teinte', 'Couleur et intensité de coloration', 'Rotation de palette', 'Priorité d’affichage', 'Visibilité', 'Participation au mélange'],
    help: 'Sélectionnez une catégorie ou des propriétés individuelles. Les deux acteurs doivent être créés. Image et vitesse peuvent être copiées en conservant le clip de destination ; l’image doit exister dans ce clip. État/clip exigent des IDs ou clés de clip correspondants. Les couleurs exigent des formats de palette identiques. Effets et transformations utilisent des copies indépendantes et exigent des ressources natives disponibles. Scripts, physique et ressources restent ceux de la destination. Les poids du mélange restent partagés par la scène.',
  },
  ar_SA: {
    categories: ['الموضع', 'الحركة', 'التحويل', 'لوحة الألوان', 'التأثيرات', 'العرض'],
    properties: ['الموضع X', 'الموضع Y', 'الاتجاه', 'الحالة', 'المقطع', 'الإطار', 'السرعة', 'التشغيل (تكرار، إيقاف، عكس)', 'الدوران', 'المقياس', 'الميل', 'انعكاس أفقي', 'انعكاس عمودي', 'ألوان اللوحة (بما فيها السطوع)', 'عكس الألوان', 'التشبع', 'درجة اللون', 'لون الصبغة وشدتها', 'تدوير اللوحة', 'أولوية الرسم', 'الظهور', 'المشاركة في المزج'],
    help: 'اختر فئة أو خصائص فردية. يجب أن تكون الشخصيتان موجودتين. يمكن نسخ الإطار والسرعة مع الاحتفاظ بمقطع الوجهة؛ يجب أن يوجد الإطار فيه. تتطلب الحالة والمقطع معرّفات أو مفاتيح مقطع متوافقة. تتطلب الألوان تنسيقات لوحة متطابقة. تستخدم التأثيرات والتحويلات نسخًا مستقلة وتتطلب موارد أصلية متاحة. تبقى النصوص البرمجية والفيزياء والموارد للوجهة. تبقى أوزان المزج مشتركة في المشهد.',
  },
};
for (const language of Object.keys(selections) as AppLanguage[]) {
  const selection = selections[language];
  Object.assign(actorCopyCatalogs[language],
    Object.fromEntries(categoryKeys.map((key, index) => ['events.copyActor.category.' + key, selection.categories[index]])),
    Object.fromEntries(propertyKeys.map((key, index) => ['events.copyActor.property.' + key, selection.properties[index]])),
    { 'events.copyActor.help': selection.help });
}

const invertedCopy: Record<AppLanguage, [string, string]> = {
  en_US: ['Invert vertical direction', 'When copying Direction or Clip: up ↔ down, including diagonals. Keeps left/right, position and pixel orientation. The destination needs the opposite directional clip.'],
  pt_BR: ['Inverter direção vertical', 'Ao copiar Direção ou Clipe: cima ↔ baixo, incluindo diagonais. Mantém esquerda/direita, posição e orientação da imagem. O destino precisa ter o clipe da direção oposta.'],
  es_ES: ['Invertir dirección vertical', 'Al copiar Dirección o Clip: arriba ↔ abajo, incluidas las diagonales. Conserva izquierda/derecha, posición y orientación de la imagen. El destino necesita el clip de la dirección opuesta.'],
  fr_FR: ['Inverser la direction verticale', 'Lors de la copie de Direction ou Clip : haut ↔ bas, diagonales comprises. Conserve gauche/droite, position et orientation de l’image. La destination doit posséder le clip de direction opposée.'],
  ar_SA: ['عكس الاتجاه العمودي', 'عند نسخ الاتجاه أو المقطع: أعلى ↔ أسفل، بما فيها الأقطار. يحتفظ باليمين واليسار والموضع واتجاه الصورة. تحتاج الوجهة إلى مقطع الاتجاه المعاكس.'],
};
for (const language of Object.keys(invertedCopy) as AppLanguage[]) {
  actorCopyCatalogs[language]['events.copyActor.invertVertical'] = invertedCopy[language][0];
  actorCopyCatalogs[language]['events.copyActor.invertVerticalHelp'] = invertedCopy[language][1];
}

const customKeys = ['categories', 'directionInvert', 'animationInvert', 'invertValue', 'axis.none', 'axis.x', 'axis.y', 'axis.both', 'customHelp'];
const customRows: Record<AppLanguage, string[]> = {
  en_US: ['Categories to copy', 'Invert direction', 'Invert animation direction', 'Invert value', 'None', 'X (left/right)', 'Y (up/down)', 'X and Y', 'Choose categories first, then their properties. Direction and animation can be inverted independently on X, Y or both axes. Rotation and shear reverse their sign; flips, visibility and blend use the opposite boolean value. Position and other properties keep normal copy behavior. Directional clips must exist in the destination.'],
  pt_BR: ['Categorias para copiar', 'Inverter direção', 'Inverter direção da animação', 'Inverter valor', 'Nenhum', 'X (esquerda/direita)', 'Y (cima/baixo)', 'X e Y', 'Escolha primeiro as categorias e depois suas propriedades. Direção e animação podem ser invertidas separadamente em X, Y ou ambos. Rotação e inclinação trocam o sinal; flips, visibilidade e blend usam o valor booleano oposto. Posição e demais propriedades mantêm a cópia normal. Os clipes direcionais precisam existir no destino.'],
  es_ES: ['Categorías para copiar', 'Invertir dirección', 'Invertir dirección de animación', 'Invertir valor', 'Ninguno', 'X (izquierda/derecha)', 'Y (arriba/abajo)', 'X e Y', 'Elige primero las categorías y después sus propiedades. Dirección y animación se invierten por separado en X, Y o ambos. Rotación e inclinación cambian de signo; reflejos, visibilidad y mezcla usan el valor booleano opuesto. Posición y demás propiedades conservan la copia normal. Los clips direccionales deben existir en el destino.'],
  fr_FR: ['Catégories à copier', 'Inverser la direction', 'Inverser la direction d’animation', 'Inverser la valeur', 'Aucun', 'X (gauche/droite)', 'Y (haut/bas)', 'X et Y', 'Choisissez les catégories puis leurs propriétés. Direction et animation s’inversent séparément sur X, Y ou les deux axes. Rotation et inclinaison changent de signe ; retournements, visibilité et mélange prennent la valeur booléenne opposée. Position et autres propriétés conservent la copie normale. Les clips directionnels doivent exister dans la destination.'],
  ar_SA: ['الفئات المراد نسخها', 'عكس الاتجاه', 'عكس اتجاه الحركة', 'عكس القيمة', 'بدون', 'X (يسار/يمين)', 'Y (أعلى/أسفل)', 'X و Y', 'اختر الفئات أولاً ثم خصائصها. يمكن عكس الاتجاه والحركة بشكل مستقل على X أو Y أو كليهما. يعكس الدوران والميل الإشارة؛ ويعكس الانعكاس والظهور والمزج القيمة المنطقية. يحتفظ الموضع وباقي الخصائص بالنسخ العادي. يجب أن تتوفر المقاطع الاتجاهية في الوجهة.'],
};
for (const language of Object.keys(customRows) as AppLanguage[]) {
  Object.assign(actorCopyCatalogs[language], Object.fromEntries(customKeys.map((key, index) => ['events.copyActor.' + key, customRows[language][index]])));
  actorCopyCatalogs[language]['events.copyActor.help'] = customRows[language][8] + ' ' + selections[language].help;
}
