export const goals = [
 { slug: 'neural-networks', title: 'Understand how neural networks learn', plan: [
   ['Function','known'],['Loss function','taught'],['Gradient','taught'],['Gradient descent','taught'],['Learning rate','taught'],
   ['Artificial neuron','not taught yet'],['Activation function','not taught yet'],['Backpropagation','taught'],['Training and test data','not taught yet'],['Overfitting','taught']] },
 { slug: 'how-llms-work', title: 'Understand how LLMs like ChatGPT and Claude work', plan: [
   ['Tokens','taught'],['Vocabulary','not taught yet'],['Embeddings','taught'],['Neural network layer','not taught yet'],['Attention','taught'],
   ['Next-token prediction','taught'],['Sampling and temperature','taught'],['Context window','taught'],['Training cutoff','taught']] },
 { slug: 'calculus-basics', title: 'Calculus basics for machine learning', plan: [
   ['Function','taught'],['Slope','taught'],['Limit','taught'],['Derivative','taught'],['Chain rule','taught']] },
 { slug: 'car-engines', title: 'How car engines work', plan: [
   ['Four-stroke cycle','taught'],['Combustion','taught'],['Compression ratio','taught'],['Crankshaft','taught'],['Torque','taught']] },
];
export const ideas = [
 ['n_01','Loss function','Machine learning','neural-networks','A single number that measures how wrong a model’s predictions are; training tries to make it smaller.'],
 ['n_02','Gradient','Math','neural-networks','The direction and steepness in which a function rises fastest; for a loss, it says how each weight should change.'],
 ['n_03','Gradient descent','Machine learning','neural-networks','Repeatedly nudging every weight a small step against the gradient so the loss goes down.'],
 ['n_04','Learning rate','Machine learning','neural-networks','How big each gradient-descent step is; too big overshoots, too small crawls.'],
 ['n_05','Backpropagation','Deep learning','neural-networks','Working out each weight’s gradient by passing the error backwards through the network with the chain rule.'],
 ['n_06','Overfitting','Machine learning','neural-networks','A model that memorises its training examples and does worse on new ones.'],
 ['n_07','Tokens','Language and text','how-llms-work','Text is cut into pieces called tokens; the model reads and writes tokens, not letters or words.'],
 ['n_08','Embeddings','Language and text','how-llms-work','Each token becomes a list of numbers, placed so similar meanings sit close together.'],
 ['n_09','Attention','Deep learning','how-llms-work','Each token looks at the others and weighs how much each matters for what it means here.'],
 ['n_10','Next-token prediction','Deep learning','how-llms-work','An LLM is trained to guess the next token; writing is repeating that guess.'],
 ['n_11','Sampling and temperature','Probability','how-llms-work','The next token is drawn from the model’s odds; temperature flattens or sharpens them.'],
 ['n_12','Context window','Language and text','how-llms-work','The fixed number of tokens a model can see at once; older text falls out.'],
 ['n_13','Training cutoff','Machine learning','how-llms-work','The model knows nothing from after its training data ends.'],
 ['n_14','Function','Math','calculus-basics','A rule that turns each input into exactly one output.'],
 ['n_15','Slope','Math','calculus-basics','How much a line rises for each step to the right.'],
 ['n_16','Limit','Math','calculus-basics','The value a function approaches as its input gets closer to a point.'],
 ['n_17','Derivative','Math','calculus-basics','The slope of a curve at one point: the limit of the slope over shrinking steps.'],
 ['n_18','Chain rule','Math','calculus-basics','The derivative of a function inside a function is the two derivatives multiplied.'],
 ['n_19','Four-stroke cycle','Mechanics','car-engines','Intake, compression, power and exhaust: the four piston strokes that make one power pulse.'],
 ['n_20','Combustion','Chemistry','car-engines','Fuel burning with oxygen releases heat, which makes gas expand and push the piston.'],
 ['n_21','Compression ratio','Mechanics','car-engines','How much the piston squeezes the mixture; higher squeezes more power out of the same fuel.'],
 ['n_22','Crankshaft','Mechanics','car-engines','Turns the pistons’ up-and-down pushes into rotation.'],
 ['n_23','Torque','Physics','car-engines','Turning force: how hard the engine twists the crankshaft.'],
];
export function context(saved = []) {
  const chats = goals.map((g) => `Chat ${g.slug}: ${g.title}\n` + g.plan.map(([n, st], i) => `  ${i + 1}. ${n} (${st})`).join('\n') +
    `\n  Ideas it taught: ${ideas.filter((x) => x[3] === g.slug).map((x) => `${x[0]} ${x[1]}`).join('; ')}`).join('\n\n');
  const ideasText = 'Every idea in the brain:\n' + ideas.map(([id, n, b, , st]) => `- ${id} ${n} [${b}]: ${st}`).join('\n');
  const subjects = [...new Set(ideas.map((x) => x[2]))];
  return `The learner's goals:\n${chats}\n\n${ideasText}\n\nConcepts the learner already knew:\n- Function\n\nLessons taught but not added to the brain yet:\n(none)\n\n` +
    `Topics the learner said they don't want to learn:\n(none)\n\nSubjects already in use: ${subjects.join(', ')}\n\nNext concepts saved last time:\n${JSON.stringify(saved)}`;
}
