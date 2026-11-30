import { AUTHORING_RULES } from './actionkit/authoring'

export const ACTION_RULES = [
  AUTHORING_RULES,
  'Use a custom action when the user wants their own workflow as a new tool or model; use custom_workflow to swap the workflow behind an existing ComfyArt feature.',
  'Where it shows: with no required media input it is a model in the image or video generator, or in Audio generation, after its first output;',
  'with one or more it is in the toolbar of selected shapes of the first required input kind (image, video, audio or 3D model), and the user picks the other inputs on the canvas.',
  'A mask input is painted over the source image. list_actions shows every action with its place.',
  'run_action {action, inputs, params, prompt} runs one: inputs maps input labels or keys to canvas shape ids of the right kind, params maps param labels or keys to values ("random" keeps a random param random),',
  'prompt fills the main prompt; it returns ids for wait_generation, and results land next to the first input.',
].join(' ')
