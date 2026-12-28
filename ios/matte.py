"""Robust Video Matting as one Core ML model with a function for upright and one for lying frames, which share the weights."""
import sys
import coremltools as ct, numpy as np, torch
from model import MattingNetwork

net = MattingNetwork('resnet50').eval()
net.load_state_dict(torch.load(sys.argv[1], map_location='cpu', weights_only=True))


class Fixed(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.net = net

    def forward(self, src, r1, r2, r3, r4):
        person, mask, *states = self.net(src, r1, r2, r3, r4, 0.4)  # finds the shape at two fifths of the size, then the edge at all of it
        return (person * 255, mask, *states)


both = ct.utils.MultiFunctionDescriptor()
for name, w, h in [('upright', 720, 1280), ('lying', 1280, 720)]:
    src, states = torch.rand(1, 3, h, w), [torch.zeros(1, depth, h // part, w // part) for depth, part in [(16, 5), (32, 10), (64, 20), (128, 40)]]
    with torch.no_grad():
        traced = torch.jit.trace(Fixed(), (src, *states), check_trace=False)
    ct.convert(traced, convert_to='mlprogram', minimum_deployment_target=ct.target.iOS18, compute_precision=ct.precision.FLOAT16,
        inputs=[ct.ImageType('src', shape=src.shape, scale=1 / 255, color_layout=ct.colorlayout.RGB)] + [ct.TensorType(f'r{i}i', shape=s.shape, dtype=np.float16) for i, s in enumerate(states, 1)],
        outputs=[ct.ImageType('fgr', color_layout=ct.colorlayout.RGB), ct.ImageType('pha', color_layout=ct.colorlayout.GRAYSCALE_FLOAT16)] + [ct.TensorType(f'r{i}o', dtype=np.float16) for i in range(1, 5)]).save(name + '.mlpackage')
    both.add_function(name + '.mlpackage', src_function_name='main', target_function_name=name)
both.default_function_name = 'upright'
ct.utils.save_multifunction(both, 'Matte.mlpackage')
